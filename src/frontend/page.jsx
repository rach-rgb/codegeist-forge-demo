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
import { ImageSpike } from './ImageSpike';

/** Project page: log input → analysis → decision gate → new ticket / add evidence to an existing ticket / hold */

const VERDICT_MESSAGE = {
  normal: { appearance: 'success', text: 'Normal connection (reached VIDEO ON, no rule matched). No ticket needed.' },
  unknown: { appearance: 'warning', text: 'No rule matched, but there is no VIDEO ON either. Check that the log is complete.' },
  empty: { appearance: 'warning', text: 'No recognized events. Check the log format.' },
};

const ErrorMessage = ({ children }) => (
  <SectionMessage appearance="error">
    <Text>{children}</Text>
  </SectionMessage>
);

/** One-click demo for first-time visitors: creates a ticket from the default sample, skipping the decision gate. */
const QuickDemo = () => {
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [error, setError] = useState(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke('createDemoIssue');
      if (result.error) setError(result.error);
      else setCreated(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h3">Quick start</Heading>
      <Text>
        Create a ticket from the built-in sample log in one click to see what the app writes to Jira. The full flow below adds the
        decision gate (duplicates, resolution history and owner team from Teamwork Graph) before anything is written.
      </Text>
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} onClick={create}>
          {error ? 'Try again' : 'Create demo issue (1 click)'}
        </LoadingButton>
      </Inline>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {created && (
        <SectionMessage appearance={created.warnings.length ? 'warning' : 'success'} title="Demo issue created">
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            from the sample {`"${created.sample.title}"`} ({created.sample.kind}). Open it and click {'"HDMI Analysis"'} once in the
            app menu next to the title to see the analysis panel.
          </Text>
          {created.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
};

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
      <Text>The description includes the symptom, stage progress, candidate causes with evidence lines, environment and suggested reproduction.</Text>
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
  const [spikeImage, setSpikeImage] = useState(false);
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
      .then((data) => {
        setSamples(data.samples ?? []);
        setSpikeImage(Boolean(data.spikeImage));
      })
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

  /** Decision gate: Teamwork Graph context + (if configured) Jev. If it fails, the rule-based preview still works. */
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
      <QuickDemo />
      <DemoHistory />
      <Stack space="space.100">
        <Heading as="h3">1. Log input</Heading>
        <Text>
          Paste an HDMI log or pick a sample. Each line is {'"time SRC|SNK EVENT key=value"'}, and device info header lines are{' '}
          {'"# key=value"'}.
        </Text>
        <Select
          placeholder="Pick a sample log"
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

      {gateLoading && <Spinner label="Preparing the decision gate (checking Teamwork Graph)" />}
      {gateError && (
        <SectionMessage appearance="warning">
          <Text>Could not load the decision gate, so continuing on the rules alone ({gateError}).</Text>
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
        <Text>No rule matched in this log, so a new ticket cannot be created. Pick hold instead.</Text>
      )}

      {evidenceAdded && (
        <SectionMessage appearance="success" title="Evidence added to the existing ticket">
          <Text>
            Commented on{' '}
            <Link href={evidenceAdded.url} openNewTab>
              {evidenceAdded.key}
            </Link>
            . This issue now has {evidenceAdded.reproCount} piece(s) of evidence.
          </Text>
          {evidenceAdded.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}

      {created && (
        <SectionMessage appearance="success" title="Ticket created">
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            ({created.issueType}). Open the issue and click {'"HDMI Analysis"'} once in the app menu next to the title to open the
            panel with the analysis and decision record.
          </Text>
          {created.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}

      {spikeImage && <ImageSpike />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
