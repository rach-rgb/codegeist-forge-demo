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
import { AnalysisView } from './AnalysisView';
import { DecisionGate, gateRecord } from './DecisionGate';
import { DemoHistory } from './DemoHistory';
import { useI18n } from './i18n';

/** 프로젝트 페이지 (문구는 i18n 카탈로그의 ui.*): 로그 입력 → 분석 → 판정 게이트 → 새 티켓 / 기존 티켓에 근거 추가 / 보류 */

/** 이슈가 아닌 판정의 안내 (문구는 ui.verdict.<판정>) */
const VERDICT_APPEARANCE = { normal: 'success', unknown: 'warning', empty: 'warning' };

const ErrorMessage = ({ children }) => (
  <SectionMessage appearance="error">
    <Text>{children}</Text>
  </SectionMessage>
);

const TicketPreview = ({ text, draft, priorities, gate, onCreated, t, call }) => {
  const [summary, setSummary] = useState(draft.summary);
  const [priority, setPriority] = useState(gate?.recommendation.priority ?? draft.priority);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const result = await call('createTicket', {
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
      <Heading as="h3">{t('ui.ticket.heading')}</Heading>
      <Stack space="space.050">
        <Label labelFor="ticket-summary">{t('ui.ticket.summary')}</Label>
        <Textfield
          id="ticket-summary"
          value={summary}
          maxLength={255}
          onChange={(e) => setSummary(e.target.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ticket-priority">{t('ui.ticket.priority')}</Label>
        <Select
          inputId="ticket-priority"
          options={priorities.map((p) => ({ label: p, value: p }))}
          value={{ label: priority, value: priority }}
          onChange={(option) => setPriority(option.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Text>{t('ui.ticket.labels')}</Text>
        <TagGroup>
          {draft.labels.map((label) => (
            <Tag key={label} text={label} />
          ))}
        </TagGroup>
      </Stack>
      <Text>{t('ui.ticket.descriptionHelp')}</Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={creating} onClick={create}>
          {error ? t('ui.common.retry') : t('ui.ticket.create')}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

const App = () => {
  const { t, call, ready } = useI18n();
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
    if (!ready) return;
    call('getSamples')
      .then((data) => setSamples(data.samples ?? []))
      .catch(() => setSamples([]));
  }, [ready, call]);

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
      const data = await call('getDecision', { text });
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
      const data = await call('analyzeLog', { text });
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
  const verdict = result?.analysis.verdict;
  const message = VERDICT_APPEARANCE[verdict] ? { appearance: VERDICT_APPEARANCE[verdict], text: t(`ui.verdict.${verdict}`) } : null;

  if (!ready) return <Spinner />;

  return (
    <Stack space="space.300">
      <DemoHistory t={t} call={call} />
      <Stack space="space.100">
        <Heading as="h3">{t('ui.input.heading')}</Heading>
        <Text>{t('ui.input.help')}</Text>
        <Select
          placeholder={t('ui.input.pickSample')}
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
            {t('ui.input.analyze')}
          </LoadingButton>
        </Inline>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Stack>

      {result && (
        <Stack space="space.100">
          <Heading as="h3">{t('ui.analysis.heading')}</Heading>
          <AnalysisView analysis={result.analysis} t={t} />
          {message && (
            <SectionMessage appearance={message.appearance}>
              <Text>{message.text}</Text>
            </SectionMessage>
          )}
        </Stack>
      )}

      {gateLoading && <Spinner label={t('ui.gate.loading')} />}
      {gateError && (
        <SectionMessage appearance="warning">
          <Text>{t('ui.gate.loadFailed', { error: gateError })}</Text>
        </SectionMessage>
      )}
      {gate && !created && !evidenceAdded && (
        <DecisionGate
          text={text}
          gate={gate}
          decision={decision}
          onDecisionChange={setDecision}
          onEvidenceAdded={setEvidenceAdded}
          t={t}
          call={call}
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
          t={t}
          call={call}
        />
      )}
      {result && !result.draft && decision === 'new' && (
        <Text>{t('ui.ticket.noRule')}</Text>
      )}

      {evidenceAdded && (
        <SectionMessage appearance="success" title={t('ui.evidence.addedTitle')}>
          <Text>
            <Link href={evidenceAdded.url} openNewTab>
              {evidenceAdded.key}
            </Link>{' '}
            {t('ui.evidence.added', { count: evidenceAdded.reproCount })}
          </Text>
          {evidenceAdded.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}

      {created && (
        <SectionMessage appearance="success" title={t('ui.created.title')}>
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            {t('ui.created.body', { issueType: created.issueType })}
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
