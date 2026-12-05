import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  CodeBlock,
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
import { SCENARIO_CATALOG } from '../core/analysis/logGenerator';
import {
  ADAPTER_OPTIONS,
  applyHardwareContextOverrides,
  CABLE_OPTIONS,
  FREQUENCY_OPTIONS,
  LOCAL_EDID_SNIPPETS,
  STORED_LOG_CHAR_LIMIT,
} from '../core/analysis/signalTelemetry';
import { gateRecordOf } from '../core/gate/verdict';
import { AnalysisView, deriveEnrichedAnalysis } from './AnalysisView';
import { CaseConfirmation, LiveCaseTracker } from './CaseTracker';
import { DecisionGate } from './DecisionGate';
import { DemoHistory } from './DemoHistory';
import { QuickDemo } from './QuickDemo';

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

const ErrorMessage = ({ children }) => (
  <SectionMessage appearance="error">
    <Text>{children}</Text>
  </SectionMessage>
);

const SCENARIO_OPTIONS = SCENARIO_CATALOG.map((s) => ({
  label: `${s.label}${s.expectedRule ? ` (${s.expectedRule})` : ' (Normal)'}`,
  value: s.id,
}));

const SeededGeneratorBar = ({ defaultScenarioId, onGenerated }) => {
  const initialScenario =
    defaultScenarioId && SCENARIO_CATALOG.some((s) => s.id === defaultScenarioId)
      ? defaultScenarioId
      : 'frl-fallback';
  const [scenarioId, setScenarioId] = useState(initialScenario);
  const [seed, setSeed] = useState('42');
  const [generating, setGenerating] = useState(false);
  const [benchmarking, setBenchmarking] = useState(false);
  const [benchmark, setBenchmark] = useState(null);
  const [error, setError] = useState(null);

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await invoke('generateScenarioLog', {
        scenarioId,
        seed,
        includeBenchmark: false,
      });
      if (res?.error) setError(res.error);
      else if (res?.text) onGenerated(res.text);
      else setError('Generator returned an empty log.');
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const runBenchmark = async () => {
    setBenchmarking(true);
    setError(null);
    try {
      const res = await invoke('generateScenarioLog', { scenarioId, seed, includeBenchmark: true });
      if (res?.error) setError(res.error);
      else if (res?.benchmark) setBenchmark(res.benchmark);
      else setError('Benchmark did not return a summary.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBenchmarking(false);
    }
  };

  return (
    <Stack space="space.075">
      <Text weight="bold">
        Deterministic seeded generator (proves rules are not hardcoded to static strings)
      </Text>
      <Inline space="space.100" alignBlock="end" shouldWrap>
        <Stack space="space.025">
          <Label labelFor="seed-scenario">Fault scenario</Label>
          <Select
            inputId="seed-scenario"
            options={SCENARIO_OPTIONS}
            value={SCENARIO_OPTIONS.find((o) => o.value === scenarioId) ?? SCENARIO_OPTIONS[0]}
            onChange={(opt) => opt && setScenarioId(opt.value)}
          />
        </Stack>
        <Stack space="space.025">
          <Label labelFor="seed-input">PRNG seed</Label>
          <Textfield
            id="seed-input"
            value={seed}
            maxLength={24}
            onChange={(e) => setSeed(e.target.value)}
          />
        </Stack>
        <LoadingButton isLoading={generating} onClick={generate}>
          Generate seeded log
        </LoadingButton>
        <LoadingButton isLoading={benchmarking} onClick={runBenchmark}>
          Run 35-seed noise benchmark
        </LoadingButton>
        {benchmark && (
          <Button appearance="subtle" onClick={() => setBenchmark(null)}>
            Hide benchmark
          </Button>
        )}
      </Inline>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {benchmark && (
        <SectionMessage appearance="information" title="Determinism & noise-tolerance check">
          <Text>{benchmark.summary}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};

const RealDeviceHelper = () => {
  const [open, setOpen] = useState(false);
  return (
    <Stack space="space.050">
      <Inline>
        <Button appearance="subtle" onClick={() => setOpen((v) => !v)}>
          {open
            ? 'Hide real HDMI device EDID extraction commands'
            : 'Test with your own connected HDMI monitor / TV / projector (1-line command)'}
        </Button>
      </Inline>
      {open && (
        <Stack space="space.050">
          <Text>
            Run either read-only one-liner on your PC to read the live 128B/256B EDID hex from any
            connected HDMI sink (monitor, TV, projector, AVR) and paste it onto an{' '}
            {'"EDID_READ result=OK edid=<hex>"'} line:
          </Text>
          <Text weight="bold">Windows PowerShell:</Text>
          <CodeBlock
            language="powershell"
            showLineNumbers={false}
            text={LOCAL_EDID_SNIPPETS.windowsPowerShell}
          />
          <Text weight="bold">Linux (DRM):</Text>
          <CodeBlock
            language="bash"
            showLineNumbers={false}
            text={LOCAL_EDID_SNIPPETS.linuxShell}
          />
        </Stack>
      )}
    </Stack>
  );
};

const HardwareContextPicker = ({
  cable,
  adapter,
  frequency,
  onCableChange,
  onAdapterChange,
  onFrequencyChange,
}) => (
  <Stack space="space.075">
    <Text weight="bold">
      Optional cable, adapter &amp; frequency (defaults to auto-detected—no typing needed)
    </Text>
    <Text>
      Passive copper HDMI cables have no electronic chip to report certification. Leave on
      Auto-detect to submit immediately, or pick a known cable/adapter/frequency in one click so
      Jira records exact reproduction conditions on the ticket and Case Confirmation.
    </Text>
    <Inline space="space.150" alignBlock="end" shouldWrap>
      <Stack space="space.025">
        <Label labelFor="hw-cable-select">HDMI cable type</Label>
        <Select
          inputId="hw-cable-select"
          options={CABLE_OPTIONS}
          value={CABLE_OPTIONS.find((o) => o.value === cable) ?? CABLE_OPTIONS[0]}
          onChange={(opt) => opt && onCableChange(opt.value)}
        />
      </Stack>
      <Stack space="space.025">
        <Label labelFor="hw-adapter-select">Adapter / gender / repeater</Label>
        <Select
          inputId="hw-adapter-select"
          options={ADAPTER_OPTIONS}
          value={ADAPTER_OPTIONS.find((o) => o.value === adapter) ?? ADAPTER_OPTIONS[0]}
          onChange={(opt) => opt && onAdapterChange(opt.value)}
        />
      </Stack>
      <Stack space="space.025">
        <Label labelFor="hw-freq-select">Occurrence frequency</Label>
        <Select
          inputId="hw-freq-select"
          options={FREQUENCY_OPTIONS}
          value={FREQUENCY_OPTIONS.find((o) => o.value === frequency) ?? FREQUENCY_OPTIONS[0]}
          onChange={(opt) => opt && onFrequencyChange(opt.value)}
        />
      </Stack>
    </Inline>
  </Stack>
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
  const [sampleId, setSampleId] = useState(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [gate, setGate] = useState(null);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState(null);
  const [decision, setDecision] = useState(null);
  const [cableChoice, setCableChoice] = useState('auto');
  const [adapterChoice, setAdapterChoice] = useState('auto');
  const [frequencyChoice, setFrequencyChoice] = useState('auto');
  const [confirmation, setConfirmation] = useState(null);
  const [sessionCases, setSessionCases] = useState([]);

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
    setCableChoice('auto');
    setAdapterChoice('auto');
    setFrequencyChoice('auto');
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
        if (!['normal', 'empty'].includes(data.analysis.verdict)) loadGate(text);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const effectiveText = applyHardwareContextOverrides(text, {
    cable: cableChoice,
    adapter: adapterChoice,
    frequency: frequencyChoice,
  });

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
    setSessionCases((prev) => [
      {
        key: built.key,
        url: built.url,
        summary: built.summary,
        status: 'Open',
        team: built.team,
        reproCount: built.reproCount,
      },
      ...prev.filter((item) => item.key !== built.key),
    ]);
  };

  const sampleOptions = samples.map((s) => ({ label: `${s.title} · ${s.kind}`, value: s.id }));
  const message = VERDICT_MESSAGE[result?.analysis.verdict] ?? null;

  return (
    <Stack space="space.300">
      <QuickDemo />
      <DemoHistory />
      <LiveCaseTracker sessionCases={sessionCases} />

      <Stack space="space.100">
        <Heading as="h3">1. Log input</Heading>
        <Text>
          {
            'Paste an HDMI log from any source and sink (monitor, TV, projector, AVR/soundbar, splitter, or capture device) or pick a sample. Each line is "time SRC|SNK EVENT key=value", and device info goes in "# key=value" header lines.'
          }
        </Text>
        <Select
          placeholder={'Pick a sample log'}
          options={sampleOptions}
          value={sampleOptions.find((o) => o.value === sampleId) ?? null}
          onChange={pickSample}
        />
        <SeededGeneratorBar
          key={sampleId ?? 'custom'}
          defaultScenarioId={sampleId}
          onGenerated={(seededText) => {
            setText(seededText);
            setSampleId(null);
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
            setSampleId(null);
            reset();
          }}
        />
        {text.length > STORED_LOG_CHAR_LIMIT && (
          <SectionMessage appearance="warning">
            <Text>
              This log is {text.length.toLocaleString()} characters. Verified rule evidence lines
              are still saved in the Jira ticket, but the raw log archive in the issue panel is
              capped at {STORED_LOG_CHAR_LIMIT.toLocaleString()} characters—trim idle lines around
              the failure if tail events matter.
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
        <HardwareContextPicker
          cable={cableChoice}
          adapter={adapterChoice}
          frequency={frequencyChoice}
          onCableChange={setCableChoice}
          onAdapterChange={setAdapterChoice}
          onFrequencyChange={setFrequencyChoice}
        />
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
          key={effectiveText}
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
