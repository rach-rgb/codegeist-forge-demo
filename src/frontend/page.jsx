import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
  Spinner,
  Inline,
  Label,
  Link,
  LoadingButton,
  SectionMessage,
  Select,
  Stack,
  Tag,
  TagGroup,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { AnalysisView } from './AnalysisView';
import { DecisionGate, gateRecord } from './DecisionGate';
import { DemoHistory } from './DemoHistory';

/** 프로젝트 페이지: 로그 입력 → 분석 → 판정 게이트 → 새 티켓 / 기존 티켓에 근거 추가 / 보류 */

const VERDICT_MESSAGE = {
  normal: { appearance: 'success', text: '정상 연결입니다 (VIDEO ON 도달, 걸린 규칙 없음). 티켓이 필요 없습니다.' },
  unknown: { appearance: 'warning', text: '걸린 규칙은 없지만 VIDEO ON 도 없습니다. 로그가 충분한지 확인하세요.' },
  empty: { appearance: 'warning', text: '인식한 이벤트가 없습니다. 로그 형식을 확인하세요.' },
};

const ErrorMessage = ({ children }) => (
  <SectionMessage appearance="error">
    <Text>{children}</Text>
  </SectionMessage>
);

const TicketPreview = ({ text, draft, priorities, gate, onCreated }) => {
  const [summary, setSummary] = useState(draft.summary);
  const [priority, setPriority] = useState(gate?.recommendation.priority ?? draft.priority);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const result = await invoke('createTicket', {
        text,
        summary,
        priority,
        gate: gate ? gateRecord(gate) : undefined,
      });
      if (result.error) setError(result.error);
      else onCreated(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Stack space="space.150">
      <Heading as="h3">4. 티켓 미리보기</Heading>
      <Stack space="space.050">
        <Label labelFor="ticket-summary">요약</Label>
        <Textfield
          id="ticket-summary"
          value={summary}
          maxLength={255}
          onChange={(e) => setSummary(e.target.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ticket-priority">우선순위</Label>
        <Select
          inputId="ticket-priority"
          options={priorities.map((p) => ({ label: p, value: p }))}
          value={{ label: priority, value: priority }}
          onChange={(option) => setPriority(option.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Text>라벨</Text>
        <TagGroup>
          {draft.labels.map((label) => (
            <Tag key={label} text={label} />
          ))}
        </TagGroup>
      </Stack>
      <Text>설명에는 증상, 단계 진행, 원인 후보와 근거 줄, 환경, 재현 제안이 들어갑니다.</Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={creating} onClick={create}>
          {error ? '다시 시도' : 'Jira 티켓 만들기'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

const App = () => {
  const [samples, setSamples] = useState([]);
  const [sampleId, setSampleId] = useState(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [gate, setGate] = useState(null);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState(null);
  const [decision, setDecision] = useState(null);
  const [evidenceAdded, setEvidenceAdded] = useState(null);

  useEffect(() => {
    invoke('getSamples')
      .then((data) => setSamples(data.samples ?? []))
      .catch(() => setSamples([]));
  }, []);

  const reset = () => {
    setResult(null);
    setCreated(null);
    setError(null);
    setGate(null);
    setGateError(null);
    setDecision(null);
    setEvidenceAdded(null);
  };

  /** 판정 게이트: Teamwork Graph 맥락 + (설정된 경우) Jev. 실패해도 규칙 기준 미리보기로 진행합니다. */
  const loadGate = async () => {
    setGateLoading(true);
    try {
      const data = await invoke('getDecision', { text });
      if (data.error) {
        setGateError(data.error);
        setDecision('new');
      } else {
        setGate(data.gate);
        setDecision(data.gate.recommendation.decision);
      }
    } catch (err) {
      setGateError(err.message);
      setDecision('new');
    } finally {
      setGateLoading(false);
    }
  };

  const pickSample = (option) => {
    const sample = samples.find((s) => s.id === option?.value);
    if (!sample) return;
    setSampleId(sample.id);
    setText(sample.text);
    reset();
  };

  const analyze = async () => {
    setAnalyzing(true);
    reset();
    try {
      const data = await invoke('analyzeLog', { text });
      if (data.error) setError(data.error);
      else {
        setResult(data);
        if (!['normal', 'empty'].includes(data.analysis.verdict)) loadGate();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const sampleOptions = samples.map((s) => ({ label: `${s.title} · ${s.kind}`, value: s.id }));
  const message = result && VERDICT_MESSAGE[result.analysis.verdict];

  return (
    <Stack space="space.300">
      <DemoHistory />
      <Stack space="space.100">
        <Heading as="h3">1. 로그 입력</Heading>
        <Text>HDMI 로그를 붙여넣거나 샘플을 고르세요. 한 줄 형식은 {'"시각 SRC|SNK 이벤트 key=value"'}, 기기 정보 머리줄은 {'"# key=value"'} 입니다.</Text>
        <Select
          placeholder="샘플 로그 고르기"
          options={sampleOptions}
          value={sampleOptions.find((o) => o.value === sampleId) ?? null}
          onChange={pickSample}
        />
        <TextArea
          value={text}
          isMonospaced
          minimumRows={12}
          placeholder="09:14:02.120 SNK HPD state=HIGH"
          onChange={(e) => {
            setText(e.target.value);
            setSampleId(null);
            reset();
          }}
        />
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={analyzing}
            isDisabled={!text.trim()}
            onClick={analyze}
          >
            분석
          </LoadingButton>
        </Inline>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Stack>

      {result && (
        <Stack space="space.100">
          <Heading as="h3">2. 분석 결과</Heading>
          <AnalysisView analysis={result.analysis} />
          {message && (
            <SectionMessage appearance={message.appearance}>
              <Text>{message.text}</Text>
            </SectionMessage>
          )}
        </Stack>
      )}

      {gateLoading && <Spinner label="판정 게이트 준비 중 (Teamwork Graph 확인)" />}
      {gateError && (
        <SectionMessage appearance="warning">
          <Text>판정 게이트를 불러오지 못해 규칙 기준으로 진행합니다 ({gateError}).</Text>
        </SectionMessage>
      )}
      {gate && !created && !evidenceAdded && (
        <DecisionGate
          text={text}
          gate={gate}
          decision={decision}
          onDecisionChange={setDecision}
          onEvidenceAdded={setEvidenceAdded}
        />
      )}

      {result?.draft && decision === 'new' && !created && (
        <TicketPreview
          key={text}
          text={text}
          draft={result.draft}
          priorities={result.priorities}
          gate={gate}
          onCreated={setCreated}
        />
      )}
      {result && !result.draft && decision === 'new' && (
        <Text>이 로그에서는 걸린 규칙이 없어 새 티켓을 만들 수 없습니다. 보류를 고르세요.</Text>
      )}

      {evidenceAdded && (
        <SectionMessage appearance="success" title="기존 티켓에 근거를 추가했습니다">
          <Text>
            <Link href={evidenceAdded.url} openNewTab>
              {evidenceAdded.key}
            </Link>{' '}
            에 코멘트를 달았습니다. 이 이슈의 근거는 이제 {evidenceAdded.reproCount}건입니다.
          </Text>
          {evidenceAdded.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}

      {created && (
        <SectionMessage appearance="success" title="티켓을 만들었습니다">
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            ({created.issueType}). 이슈를 열고 제목 옆 앱 메뉴에서 {'"HDMI Analysis"'} 를 한 번 누르면 분석 결과와 판정 기록 패널이 열립니다.
          </Text>
          {created.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
