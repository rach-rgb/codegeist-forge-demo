import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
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

/** 프로젝트 페이지: 로그 입력 → 분석 → 티켓 미리보기 → Jira 이슈 생성 */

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

const TicketPreview = ({ text, draft, priorities, onCreated }) => {
  const [summary, setSummary] = useState(draft.summary);
  const [priority, setPriority] = useState(draft.priority);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const result = await invoke('createTicket', { text, summary, priority });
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
      <Heading as="h3">3. 티켓 미리보기</Heading>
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

  useEffect(() => {
    invoke('getSamples')
      .then((data) => setSamples(data.samples ?? []))
      .catch(() => setSamples([]));
  }, []);

  const reset = () => {
    setResult(null);
    setCreated(null);
    setError(null);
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
      else setResult(data);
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

      {result?.draft && !created && (
        <TicketPreview
          key={text}
          text={text}
          draft={result.draft}
          priorities={result.priorities}
          onCreated={setCreated}
        />
      )}

      {created && (
        <SectionMessage appearance="success" title="티켓을 만들었습니다">
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            ({created.issueType}). 이슈의 HDMI Analysis 패널에서 분석 결과를 볼 수 있습니다.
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
