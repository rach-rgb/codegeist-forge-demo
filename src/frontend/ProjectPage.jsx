import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
  Spinner,
  Inline,
  Label,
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
import { applyHardwareContextOverrides } from '../core/analysis/signalTelemetry';
import { STORED_LOG_CHARS } from '../core/analysis/ticket';
import { CASE_STATUS_TEXT } from '../core/constant/cases';
import { NO_HARDWARE_PICKS } from '../core/constant/hardware';
import { gateRecordOf } from '../core/gate/verdict';
import { RANDOM_LOG } from './constant/logSource';
import { AnalysisView, deriveEnrichedAnalysis } from './AnalysisView';
import { CaseConfirmation, LiveCaseTracker } from './CaseTracker';
import { DecisionGate } from './DecisionGate';
import { DemoHistory } from './DemoHistory';
import { ErrorMessage } from './ErrorMessage';
import { HardwareContextPicker } from './HardwareContextPicker';
import { LogSource } from './LogSource';
import { QuickDemo } from './QuickDemo';
import { RealDeviceHelper } from './RealDeviceHelper';

/** Project page: 1-click demo, live case tracker, log/EDID input, analysis, decision gate, and case confirmation */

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
        gate: gateRecordOf(gate),
      });
      if (result.error) setError(result.error);
      else onCreated({ ...result, summary });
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
        The description includes the symptom, stage progress, candidate causes with verified
        evidence lines, hardware environment, and suggested reproduction steps. Submitting issues a
        Case Confirmation and registers the ticket in the Live Case Status Tracker.
      </Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={creating} onClick={create}>
          {error ? 'Try again' : 'Create Jira ticket & issue Case Confirmation'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

function buildConfirmationPayload({
  kind,
  apiResult,
  analysis,
  effectiveText,
  gate,
  draftSummary,
}) {
  const { topology, validation, reproRecipe } = deriveEnrichedAnalysis(
    analysis ?? {},
    effectiveText,
  );
  const primary = analysis?.hits?.[0];
  const recommendedTeam =
    gate?.teams?.find((t) => t.id === gate?.recommendation?.teamId)?.name ?? null;

  return {
    kind,
    key: apiResult.key,
    url: apiResult.url,
    issueType: apiResult.issueType,
    reproCount: apiResult.reproCount ?? 1,
    warnings: apiResult.warnings ?? [],
    issuedAt: new Date().toISOString(),
    summary: apiResult.summary || draftSummary || `${apiResult.key} HDMI diagnostic`,
    team: recommendedTeam,
    topologyLine: `${topology.source.name} (${topology.source.kind}) → ${topology.connectionPath} → ${topology.sink.name} (${topology.sink.kind})`,
    cableLine: `${topology.cable.badge} · ${topology.cable.summary}`,
    diagnosisLine: primary
      ? `${primary.id} ${primary.title} (${validation.verifiedLines} verified evidence lines)`
      : `Verdict: ${analysis?.verdict ?? 'unknown'}`,
    reproRecipeLines: reproRecipe?.lines ?? [],
  };
}

const App = () => {
  const [samples, setSamples] = useState([]);
  const [choice, setChoice] = useState(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [gate, setGate] = useState(null);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState(null);
  const [decision, setDecision] = useState(null);
  const [hardware, setHardware] = useState(NO_HARDWARE_PICKS);
  const [confirmation, setConfirmation] = useState(null);
  const [sessionCases, setSessionCases] = useState([]);
  const [submissions, setSubmissions] = useState(0);

  useEffect(() => {
    invoke('getSamples')
      .then((data) => setSamples(data.samples ?? []))
      .catch(() => setSamples([]));
  }, []);

  const reset = () => {
    setResult(null);
    setConfirmation(null);
    setError(null);
    setGate(null);
    setGateError(null);
    setDecision(null);
    setHardware(NO_HARDWARE_PICKS);
  };

  /** Decision gate: Teamwork Graph context + (if configured) Jev. */
  const loadGate = async (logToCheck) => {
    setGateLoading(true);
    try {
      const data = await invoke('getDecision', { text: logToCheck });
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

  const pickSample = (sample) => {
    if (!sample) return;
    setChoice(sample.id);
    setText(sample.text);
    reset();
  };

  const pickRandom = () => {
    setChoice(RANDOM_LOG);
    setText('');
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
        if (!['normal', 'empty'].includes(data.analysis.verdict)) loadGate(text);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  // Picks are appended to the header without moving lines, so evidence line numbers match `text`.
  const effectiveText = applyHardwareContextOverrides(text, hardware);

  const recordSubmission = (kind, apiResult) => {
    const built = buildConfirmationPayload({
      kind,
      apiResult,
      analysis: result?.analysis,
      effectiveText,
      gate,
      draftSummary: result?.draft?.summary,
    });
    setConfirmation(built);
    setSubmissions((n) => n + 1);
    setSessionCases((prev) => [
      {
        key: built.key,
        url: built.url,
        summary: built.summary,
        status: CASE_STATUS_TEXT.OPEN,
        team: built.team,
        reproCount: built.reproCount,
      },
      ...prev.filter((item) => item.key !== built.key),
    ]);
  };

  const message = VERDICT_MESSAGE[result?.analysis.verdict] ?? null;

  return (
    <Stack space="space.300">
      <QuickDemo />
      <DemoHistory />
      <LiveCaseTracker sessionCases={sessionCases} refreshKey={submissions} />

      <Stack space="space.100">
        <Heading as="h3">1. Log input</Heading>
        <Text>Paste an HDMI log or choose a sample.</Text>
        <LogSource
          samples={samples}
          choice={choice}
          onPickSample={pickSample}
          onPickRandom={pickRandom}
          onGenerated={(generated) => {
            setText(generated);
            reset();
          }}
        />
        <RealDeviceHelper />
        <TextArea
          value={text}
          isMonospaced
          minimumRows={12}
          placeholder="09:14:02.120 SNK HPD state=HIGH pwr_5v=HIGH"
          onChange={(e) => {
            setText(e.target.value);
            if (choice !== RANDOM_LOG) setChoice(null);
            reset();
          }}
        />
        {text.length > STORED_LOG_CHARS && (
          <SectionMessage appearance="warning">
            <Text>
              This log is {text.length.toLocaleString()} characters. Verified rule evidence lines
              are still saved in the Jira ticket, but the raw log archive in the issue panel is
              capped at {STORED_LOG_CHARS.toLocaleString()} characters—trim idle lines around the
              failure if tail events matter.
            </Text>
          </SectionMessage>
        )}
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
          <AnalysisView analysis={result.analysis} rawText={effectiveText} />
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

      {result && !confirmation && (decision === 'new' || decision === 'add') && (
        <HardwareContextPicker picks={hardware} onChange={setHardware} />
      )}

      {gate && !confirmation && (
        <DecisionGate
          text={effectiveText}
          gate={gate}
          decision={decision}
          onDecisionChange={setDecision}
          onEvidenceAdded={(added) => recordSubmission('add', added)}
        />
      )}

      {result?.draft && decision === 'new' && !confirmation && (
        <TicketPreview
          key={text}
          text={effectiveText}
          draft={result.draft}
          priorities={result.priorities}
          gate={gate}
          onCreated={(created) => recordSubmission('new', created)}
        />
      )}
      {result && !result.draft && decision === 'new' && (
        <Text>
          No rule matched in this log, so a new ticket cannot be created. Pick hold instead.
        </Text>
      )}

      {confirmation && <CaseConfirmation confirmation={confirmation} />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
