import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { deriveEnrichedAnalysis } from '../core/analysis/enriched';
import { edidOnlyHex } from '../core/analysis/edid';
import { applyHardwareContextOverrides } from '../core/analysis/signalTelemetry';
import { NO_HARDWARE_PICKS } from '../core/constant/hardware';
import { INVOKE } from '../core/constant/invoke';
import { VERDICT } from '../core/constant/verdict';
import { LOG_TABS } from './constant/logSource';
import { AnalysisView } from './AnalysisView';
import { CaseConfirmation } from './CaseConfirmation';
import { DecisionGate } from './DecisionGate';
import { DemoHistory } from './DemoHistory';
import { EdidOnlyResult } from './EdidCheck';
import { ErrorMessage } from './ErrorMessage';
import { ExpertModeToggle } from './ExpertModeToggle';
import { HardwareContextPicker } from './HardwareContextPicker';
import { LogInput } from './LogInput';

/** Project page: demo history, log/EDID input with setup, analysis, decision gate, and case confirmation */

const TicketPreview = ({ text, draft, priorities, gate, onCreated, onGateChanged }) => {
  const [summary, setSummary] = useState(draft.summary);
  const [pickedPriority, setPickedPriority] = useState(null);
  const [pickedAssignee, setPickedAssignee] = useState(undefined);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const priority = pickedPriority ?? gate?.recommendation.priority ?? draft.priority;
  const recommendedAssignee = gate?.recommendation.assignee ?? null;
  const seenMembers = new Set();
  const memberOptions = (gate?.teams ?? []).flatMap((team) =>
    (team.members ?? [])
      .filter((m) => m?.accountId && !seenMembers.has(m.accountId) && seenMembers.add(m.accountId))
      .map((m) => ({
        label: `${m.name}${m.accountId === recommendedAssignee?.accountId ? ' (recommended)' : ''}`,
        value: m.accountId,
      })),
  );
  const assigneeOptions = [{ label: 'Unassigned', value: '' }, ...memberOptions];
  const defaultAssignee = recommendedAssignee?.accountId ?? '';
  const assignee =
    pickedAssignee !== undefined && assigneeOptions.some((o) => o.value === pickedAssignee)
      ? pickedAssignee
      : defaultAssignee;

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const result = await invoke(INVOKE.CREATE_TICKET, {
        text,
        summary,
        priority,
        assigneeId: assignee || undefined,
        // The server re-runs the gate; choosing a new ticket against its recommendation is an override.
        override: Boolean(gate) && gate.recommendation.decision !== 'new',
      });
      if (result.gate) onGateChanged(result.gate);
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
          onChange={(option) => setPickedPriority(option.value)}
        />
      </Stack>
      {memberOptions.length > 0 && (
        <Stack space="space.050">
          <Label labelFor="ticket-assignee">Assignee</Label>
          <Select
            inputId="ticket-assignee"
            options={assigneeOptions}
            value={assigneeOptions.find((o) => o.value === assignee) ?? assigneeOptions[0]}
            onChange={(option) => setPickedAssignee(option?.value ?? '')}
          />
        </Stack>
      )}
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
        evidence lines, the bandwidth and cable assessment, hardware environment, suggested
        reproduction steps and a lab reproduction recipe. Submitting also creates a case
        confirmation.
      </Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={creating} onClick={create}>
          {error ? 'Try again' : 'Create Jira ticket and confirm case'}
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
      : `Verdict: ${analysis?.verdict ?? VERDICT.UNKNOWN}`,
    reproRecipeLines: reproRecipe?.lines ?? [],
  };
}

const App = () => {
  const [samples, setSamples] = useState([]);
  const [tab, setTab] = useState(LOG_TABS.PC);
  // 탭마다 글을 따로 두어, 탭을 오가도 붙여넣은 PC 리포트가 남습니다.
  const [pcText, setPcText] = useState('');
  const [sampleText, setSampleText] = useState('');
  const [sampleId, setSampleId] = useState(null);
  // 증상은 로그 글에 넣지 않고 따로 받아 머리줄에 붙입니다. PC 리포트는 사용자가 적고, 샘플은 고른 샘플의 증상입니다.
  const [symptom, setSymptom] = useState('');
  const [sampleSymptom, setSampleSymptom] = useState('');
  const rawText = tab === LOG_TABS.PC ? pcText : sampleText;
  // A bare EDID has no log to describe, and an added line would stop it from being read as an EDID.
  const text =
    rawText.trim() && !edidOnlyHex(rawText)
      ? applyHardwareContextOverrides(rawText, {
          symptom: tab === LOG_TABS.PC ? symptom : sampleSymptom,
        })
      : rawText;
  const [result, setResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [gate, setGate] = useState(null);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState(null);
  const [decision, setDecision] = useState(null);
  const [hardware, setHardware] = useState(NO_HARDWARE_PICKS);
  const [confirmation, setConfirmation] = useState(null);
  const [expertMode, setExpertMode] = useState(true);
  // The log exactly as it was analyzed. Everything shown after Analyze (steps 2 to 4) uses this, never a later pick.
  const [analyzedText, setAnalyzedText] = useState('');
  const [analyzedCustomer, setAnalyzedCustomer] = useState('');
  const gateSeq = useRef(0);

  useEffect(() => {
    invoke(INVOKE.GET_SAMPLES)
      .then((data) => setSamples(data.samples ?? []))
      .catch(() => setSamples([]));
  }, []);

  /** Clears the analysis and everything after it; the log and the setup picks stay. */
  const clearResults = () => {
    gateSeq.current += 1;
    setResult(null);
    setConfirmation(null);
    setError(null);
    setGate(null);
    setGateLoading(false);
    setGateError(null);
    setDecision(null);
  };

  /** A new log starts over, including the setup picks. */
  const reset = () => {
    clearResults();
    setHardware(NO_HARDWARE_PICKS);
  };

  /** Decision gate: Teamwork Graph context + known causes. */
  const loadGate = useCallback(async (logToCheck) => {
    const seq = ++gateSeq.current;
    // Drop the previous gate on reloads so deleted ticket keys cannot be used while reloading.
    setGate(null);
    setGateError(null);
    setGateLoading(true);
    try {
      const data = await invoke(INVOKE.GET_DECISION, { text: logToCheck });
      if (seq !== gateSeq.current) return;
      if (data.error) {
        setGateError(data.error);
        setDecision('new');
      } else {
        setGate(data.gate);
        setDecision(data.gate.recommendation.decision);
      }
    } catch (err) {
      if (seq !== gateSeq.current) return;
      setGateError(err.message);
      setDecision('new');
    } finally {
      if (seq === gateSeq.current) setGateLoading(false);
    }
  }, []);

  // Picks are appended to the header without moving lines, so evidence line numbers match `text`.
  // A bare EDID has no header to write into, and an added line would stop it from being read as an EDID.
  // A company picked in expert mode is not written while its field is hidden.
  const picks = expertMode ? hardware : { ...hardware, customer: '' };
  const effectiveText = edidOnlyHex(text) ? text : applyHardwareContextOverrides(text, picks);

  // The result on screen stays as analyzed; toggling Expert mode only changes the view, not the analyzed setup.
  const comparablePicks = expertMode ? picks : { ...picks, customer: analyzedCustomer };
  const comparableText = edidOnlyHex(text)
    ? text
    : applyHardwareContextOverrides(text, comparablePicks);
  const setupChanged = Boolean(result) && comparableText !== analyzedText;

  /**
   * Demo tickets were deleted or created: the open gate may list tickets that no longer exist
   * or miss the new ones, so run it again for the analyzed log (including current hardware picks).
   */
  const onDemoChanged = () => {
    if (!result?.analysis || [VERDICT.NORMAL, VERDICT.EMPTY].includes(result.analysis.verdict))
      return;
    setConfirmation(null);
    loadGate(analyzedText);
  };

  const pickSample = (sample) => {
    if (!sample) return;
    setSampleId(sample.id);
    setSampleText(sample.log);
    setSampleSymptom(sample.symptom);
    reset();
  };

  const pickTab = (next) => {
    if (next === tab) return;
    setTab(next);
    reset();
  };

  const changeText = (value) => {
    if (tab === LOG_TABS.PC) setPcText(value);
    else {
      setSampleText(value);
      setSampleId(null);
    }
    // Editing the log keeps the setup picks; only a new tab or sample starts over.
    clearResults();
  };

  const changeSymptom = (value) => {
    setSymptom(value);
    clearResults();
  };

  const analyze = async () => {
    setAnalyzing(true);
    clearResults();
    const submitted = effectiveText;
    setAnalyzedText(submitted);
    setAnalyzedCustomer(picks.customer ?? '');
    try {
      const data = await invoke(INVOKE.ANALYZE_LOG, { text: submitted });
      if (data.error) setError(data.error);
      else {
        setResult(data);
        if (data.analysis && ![VERDICT.NORMAL, VERDICT.EMPTY].includes(data.analysis.verdict))
          loadGate(submitted);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const recordSubmission = (kind, apiResult) => {
    const built = buildConfirmationPayload({
      kind,
      apiResult,
      analysis: result?.analysis,
      effectiveText: analyzedText,
      gate,
      draftSummary: result?.draft?.summary,
    });
    setConfirmation(built);
  };

  return (
    <Stack space="space.300">
      <ExpertModeToggle isChecked={expertMode} onChange={setExpertMode} />
      <DemoHistory onChanged={onDemoChanged} />

      <Stack space="space.100">
        <Heading as="h3">1. Log input</Heading>
        <LogInput
          samples={samples}
          tab={tab}
          sampleId={sampleId}
          text={rawText}
          symptom={symptom}
          analyzing={analyzing}
          analyzed={Boolean(result)}
          error={error}
          onPickTab={pickTab}
          onPickSample={pickSample}
          onTextChange={changeText}
          onSymptomChange={changeSymptom}
          onAnalyze={analyze}
          setup={
            confirmation ? null : (
              <HardwareContextPicker
                picks={hardware}
                text={rawText}
                expertMode={expertMode}
                isDisabled={analyzing}
                onChange={setHardware}
              />
            )
          }
        />
        {setupChanged && (
          <Text size="small">Setup changed. Analyze again to update the result.</Text>
        )}
      </Stack>

      {result?.edidOnly && <EdidOnlyResult edidOnly={result.edidOnly} />}
      {result?.analysis && (
        <Stack space="space.100">
          <Heading as="h3">2. Analysis</Heading>
          <AnalysisView analysis={result.analysis} rawText={analyzedText} expertMode={expertMode} />
        </Stack>
      )}

      {gateLoading && <Spinner label={'Preparing the next step'} />}
      {gateError && (
        <SectionMessage appearance="warning">
          <Text>Could not load the next step, so continuing on the rules alone ({gateError}).</Text>
        </SectionMessage>
      )}

      {gate && !confirmation && !setupChanged && (
        <DecisionGate
          text={analyzedText}
          analysis={result.analysis}
          gate={gate}
          decision={decision}
          onDecisionChange={setDecision}
          onEvidenceAdded={(added) => recordSubmission('add', added)}
          onGateChanged={setGate}
        />
      )}

      {result?.draft && decision === 'new' && !confirmation && !setupChanged && (
        <TicketPreview
          key={analyzedText}
          text={analyzedText}
          draft={result.draft}
          priorities={result.priorities}
          gate={gate}
          onCreated={(created) => recordSubmission('new', created)}
          onGateChanged={setGate}
        />
      )}
      {result?.analysis && !result.draft && decision === 'new' && (
        <Text>
          No rule matched in this log, so a new ticket cannot be created. Choose &quot;Wait for more
          logs&quot; instead.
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
