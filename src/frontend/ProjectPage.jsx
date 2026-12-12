import React, { useCallback, useEffect, useRef, useState } from 'react';
import ForgeReconciler, {
  Button,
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
import { parseLog } from '../core/analysis/parser';
import { deriveEnrichedAnalysis } from '../core/analysis/enriched';
import { applyHardwareContextOverrides } from '../core/analysis/signalTelemetry';
import { NO_HARDWARE_PICKS } from '../core/constant/hardware';
import { INVOKE } from '../core/constant/invoke';
import { STORED_LOG_CHARS } from '../core/constant/storage';
import { VERDICT } from '../core/constant/verdict';
import { CAPTURE } from '../core/constant/stages';
import { PC_LOG } from './constant/logSource';
import { AnalysisView } from './AnalysisView';
import { CaseConfirmation } from './CaseConfirmation';
import { DecisionGate } from './DecisionGate';
import { DemoHistory } from './DemoHistory';
import { EdidOnlyResult } from './EdidCheck';
import { ErrorMessage } from './ErrorMessage';
import { HardwareContextPicker } from './HardwareContextPicker';
import { LogSource } from './LogSource';

/** Project page: demo history, log/EDID input, analysis, decision gate, and case confirmation */

const HARDWARE_GATE_DEBOUNCE_MS = 350;

/** 붙여넣은 글이 수집 프로그램이 만든 PC 리포트(머리줄 capture=pc-windows)인지 */
const looksLikePcReport = (text) =>
  String(parseLog(text).header.capture ?? '').toLowerCase() === CAPTURE.PC_WINDOWS;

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
        reproduction steps and a lab reproduction recipe. Submitting issues a Case Confirmation.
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
      : `Verdict: ${analysis?.verdict ?? VERDICT.UNKNOWN}`,
    reproRecipeLines: reproRecipe?.lines ?? [],
  };
}

const App = () => {
  const [samples, setSamples] = useState([]);
  const [choice, setChoice] = useState(null);
  const [text, setText] = useState('');
  // 샘플 로그는 접어 두고, 사용자가 펼친 샘플 id 를 기억합니다.
  const [openSample, setOpenSample] = useState(null);
  const [result, setResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [gate, setGate] = useState(null);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState(null);
  const [decision, setDecision] = useState(null);
  const [hardware, setHardware] = useState(NO_HARDWARE_PICKS);
  const [confirmation, setConfirmation] = useState(null);
  const gateSeq = useRef(0);
  const lastGateText = useRef('');

  useEffect(() => {
    invoke(INVOKE.GET_SAMPLES)
      .then((data) => setSamples(data.samples ?? []))
      .catch(() => setSamples([]));
  }, []);

  const reset = () => {
    gateSeq.current += 1;
    lastGateText.current = '';
    setResult(null);
    setConfirmation(null);
    setError(null);
    setGate(null);
    setGateLoading(false);
    setGateError(null);
    setDecision(null);
    setHardware(NO_HARDWARE_PICKS);
  };

  /**
   * Decision gate: Teamwork Graph context + known causes.
   * preserveDecision keeps the current gate & user-selected decision mounted while refreshing for hardware picks.
   */
  const loadGate = useCallback(async (logToCheck, { preserveDecision = false } = {}) => {
    const seq = ++gateSeq.current;
    lastGateText.current = logToCheck;
    // Drop the previous gate on full reloads so deleted ticket keys cannot be used while reloading.
    if (!preserveDecision) setGate(null);
    setGateError(null);
    setGateLoading(true);
    try {
      const data = await invoke(INVOKE.GET_DECISION, { text: logToCheck });
      if (seq !== gateSeq.current) return;
      if (data.error) {
        setGateError(data.error);
        if (!preserveDecision) setDecision('new');
      } else {
        setGate(data.gate);
        if (!preserveDecision) setDecision(data.gate.recommendation.decision);
      }
    } catch (err) {
      if (seq !== gateSeq.current) return;
      setGateError(err.message);
      if (!preserveDecision) setDecision('new');
    } finally {
      if (seq === gateSeq.current) setGateLoading(false);
    }
  }, []);

  // Picks are appended to the header without moving lines, so evidence line numbers match `text`.
  const effectiveText = applyHardwareContextOverrides(text, hardware);

  useEffect(() => {
    if (
      !result?.analysis ||
      confirmation ||
      [VERDICT.NORMAL, VERDICT.EMPTY].includes(result.analysis.verdict)
    )
      return;
    if (effectiveText === lastGateText.current) return;
    const timer = setTimeout(() => {
      loadGate(effectiveText, { preserveDecision: true });
    }, HARDWARE_GATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [effectiveText, result, confirmation, loadGate]);

  /**
   * Demo tickets were deleted or created: the open gate may list tickets that no longer exist
   * or miss the new ones, so run it again for the analyzed log (including current hardware picks).
   */
  const onDemoChanged = () => {
    if (!result?.analysis || [VERDICT.NORMAL, VERDICT.EMPTY].includes(result.analysis.verdict))
      return;
    setConfirmation(null);
    loadGate(effectiveText);
  };

  const pickSample = (sample) => {
    if (!sample) return;
    setChoice(sample.id);
    setOpenSample(null);
    setText(sample.text);
    reset();
  };

  const pickPcLog = () => {
    setChoice(PC_LOG);
    setText('');
    reset();
  };

  const isSample = samples.some((s) => s.id === choice);
  const showLog = !isSample || openSample === choice;
  const symptom = isSample ? parseLog(text).header.symptom : null;

  const analyze = async () => {
    setAnalyzing(true);
    reset();
    try {
      const data = await invoke(INVOKE.ANALYZE_LOG, { text });
      if (data.error) setError(data.error);
      else {
        setResult(data);
        if (data.analysis && ![VERDICT.NORMAL, VERDICT.EMPTY].includes(data.analysis.verdict))
          loadGate(text);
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
      effectiveText,
      gate,
      draftSummary: result?.draft?.summary,
    });
    setConfirmation(built);
  };

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h3">1. Log input</Heading>
        <LogSource
          samples={samples}
          choice={choice}
          onPickSample={pickSample}
          onPickPcLog={pickPcLog}
        />
        {symptom && <Text>Symptom: {symptom}</Text>}
        {isSample && (
          <Inline>
            <Button appearance="subtle" onClick={() => setOpenSample(showLog ? null : choice)}>
              {showLog ? 'Hide log' : 'Show log'}
            </Button>
          </Inline>
        )}
        {showLog && (
          <Stack space="space.050">
            <Label labelFor="log-text">Log</Label>
            <TextArea
              id="log-text"
              value={text}
              isMonospaced
              minimumRows={12}
              placeholder={
                choice === PC_LOG
                  ? 'Paste the PC report here'
                  : 'Paste an HDMI log, or choose a sample above'
              }
              onChange={(e) => {
                setText(e.target.value);
                if (choice !== PC_LOG) setChoice(null);
                reset();
              }}
            />
          </Stack>
        )}
        {choice === PC_LOG && text.trim() && !looksLikePcReport(text) && (
          <SectionMessage appearance="warning" title="This doesn't look like a PC report">
            <Text>Run the PC report tool again and paste exactly what it copies.</Text>
          </SectionMessage>
        )}
        {text.length > STORED_LOG_CHARS && (
          <SectionMessage appearance="warning" title="This log is very long">
            <Text>
              The issue panel keeps only the first {STORED_LOG_CHARS.toLocaleString()} characters.
              Trim lines far from the problem if the end of the log matters.
            </Text>
          </SectionMessage>
        )}
        <Inline>
          <LoadingButton
            appearance={result ? 'default' : 'primary'}
            isLoading={analyzing}
            isDisabled={!text.trim()}
            onClick={analyze}
          >
            Analyze
          </LoadingButton>
        </Inline>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Stack>

      {result?.edidOnly && <EdidOnlyResult edidOnly={result.edidOnly} />}
      {result?.analysis && (
        <Stack space="space.100">
          <Heading as="h3">2. Analysis</Heading>
          <AnalysisView analysis={result.analysis} rawText={effectiveText} />
        </Stack>
      )}

      {gateLoading && <Spinner label={'Preparing the decision gate'} />}
      {gateError && (
        <SectionMessage appearance="warning">
          <Text>
            Could not load the decision gate, so continuing on the rules alone ({gateError}).
          </Text>
        </SectionMessage>
      )}

      {result?.analysis && !confirmation && (decision === 'new' || decision === 'add') && (
        <HardwareContextPicker picks={hardware} onChange={setHardware} />
      )}

      {gate && !confirmation && (
        <DecisionGate
          text={effectiveText}
          gate={gate}
          decision={decision}
          onDecisionChange={setDecision}
          onEvidenceAdded={(added) => recordSubmission('add', added)}
          onGateChanged={setGate}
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
          onGateChanged={setGate}
        />
      )}
      {result?.analysis && !result.draft && decision === 'new' && (
        <Text>
          No rule matched in this log, so a new ticket cannot be created. Pick hold instead.
        </Text>
      )}

      {confirmation && <CaseConfirmation confirmation={confirmation} />}

      <DemoHistory onChanged={onDemoChanged} />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
