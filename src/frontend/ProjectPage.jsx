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
import { QuickDemo } from './QuickDemo';

/** 프로젝트 페이지: 로그 입력 → 분석 → 판정 게이트 → 새 티켓 / 기존 티켓에 근거 추가 / 보류 */

/** 이슈가 아닌 판정의 안내 */
const VERDICT_MESSAGE = {
  normal: {
    appearance: 'success',
    text: 'Normal connection (reached VIDEO ON, no rule matched). No ticket needed.',
  },
  unknown: {
    appearance: 'warning',
    text: 'No rule matched, but there is no VIDEO ON either. Check that the log is complete.',
  },
  empty: { appearance: 'warning', text: 'No recognized events. Check the log format.' },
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
      <Heading as="h3">4. Ticket preview</Heading>
      <Stack space="space.050">
        <Label labelFor="ticket-summary">Summary</Label>
        <Textfield
          id="ticket-summary"
          value={summary}
          maxLength={255}
          onChange={(e) => setSummary(e.target.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ticket-priority">Priority</Label>
        <Select
          inputId="ticket-priority"
          options={priorities.map((p) => ({ label: p, value: p }))}
          value={{ label: priority, value: priority }}
          onChange={(option) => setPriority(option.value)}
        />
      </Stack>
      <Stack space="space.050">
        <Text>Labels</Text>
        <TagGroup>
          {draft.labels.map((label) => (
            <Tag key={label} text={label} />
          ))}
        </TagGroup>
      </Stack>
      <Text>
        The description includes the symptom, stage progress, candidate causes with evidence lines,
        environment and suggested reproduction.
      </Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={creating} onClick={create}>
          {error ? 'Try again' : 'Create Jira ticket'}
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
  const message = VERDICT_MESSAGE[result?.analysis.verdict] ?? null;

  return (
    <Stack space="space.300">
      <QuickDemo />
      <DemoHistory />
      <Stack space="space.100">
        <Heading as="h3">1. Log input</Heading>
        <Text>
          {
            'Paste an HDMI log or pick a sample. Each line is "time SRC|SNK EVENT key=value", and device info goes in "# key=value" header lines.'
          }
        </Text>
        <Select
          placeholder={'Pick a sample log'}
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
            Analyze
          </LoadingButton>
        </Inline>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Stack>

      {result && (
        <Stack space="space.100">
          <Heading as="h3">2. Analysis</Heading>
          <AnalysisView analysis={result.analysis} />
          {message && (
            <SectionMessage appearance={message.appearance}>
              <Text>{message.text}</Text>
            </SectionMessage>
          )}
        </Stack>
      )}

      {gateLoading && <Spinner label={'Preparing the decision gate (checking Teamwork Graph)'} />}
      {gateError && (
        <SectionMessage appearance="warning">
          <Text>
            Could not load the decision gate, so continuing on the rules alone ({gateError}).
          </Text>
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
        <Text>
          No rule matched in this log, so a new ticket cannot be created. Pick hold instead.
        </Text>
      )}

      {evidenceAdded && (
        <SectionMessage appearance="success" title={'Evidence added to the existing ticket'}>
          <Text>
            <Link href={evidenceAdded.url} openNewTab>
              {evidenceAdded.key}
            </Link>{' '}
            got a comment. This issue now has {evidenceAdded.reproCount} pieces of evidence.
          </Text>
          {evidenceAdded.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}

      {created && (
        <SectionMessage appearance="success" title={'Ticket created'}>
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            {`(${created.issueType}). Open the issue and click "HDMI Analysis" once in the app menu next to the title to open the panel with the analysis and decision record.`}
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
  </React.StrictMode>,
);
