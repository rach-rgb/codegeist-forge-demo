import React, { useCallback, useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Box, Heading, Spinner, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { deriveEnrichedAnalysis } from '../core/analysis/enriched';
import { edidOnlyHex } from '../core/analysis/edid';
import { applyHardwareContextOverrides } from '../core/analysis/signalTelemetry';
import { NO_HARDWARE_PICKS } from '../core/constant/hardware';
import { INVOKE } from '../core/constant/invoke';
import { VERDICT } from '../core/constant/verdict';
import { DECISION_LABELS } from '../core/gate/recommend';
import { LOG_TABS } from './constant/logSource';
import { AnalysisView } from './AnalysisView';
import { CaseConfirmation } from './CaseConfirmation';
import { DecisionGate } from './DecisionGate';
import { DemoHistory } from './DemoHistory';
import { EdidOnlyResult } from './EdidCheck';
import { ExpertModeToggle } from './ExpertModeToggle';
import { HardwareContextPicker } from './HardwareContextPicker';
import { LogInput } from './LogInput';
import { TicketPreview } from './TicketPreview';

/** Project page: demo history, log/EDID input with setup, analysis, decision gate, and case confirmation */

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
  const [tab, setTab] = useState(LOG_TABS.SAMPLE);
  // 탭마다 글을 따로 두어, 탭을 오가도 붙여넣은 PC 리포트가 남습니다.
  const [pcText, setPcText] = useState('');
  const [sampleText, setSampleText] = useState('');
  const [sampleId, setSampleId] = useState(null);
  // 증상은 로그 글에 넣지 않고 따로 받아 머리줄에 붙입니다. PC 리포트는 사용자가 적고, 샘플은 고른 샘플의 증상입니다.
  // 샘플 글을 고치면 선택이 풀려(sampleId) 증상도 빠지므로, 붙여넣은 다른 로그에 따라붙지 않습니다.
  const [symptom, setSymptom] = useState('');
  const sampleSymptom = samples.find((s) => s.id === sampleId)?.symptom ?? '';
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

  /** A gate returned again by the server; joining a ticket is no longer possible when it lists none. */
  const changeGate = (next) => {
    setGate(next);
    setGateError(null);
    if (!next.duplicates?.items?.length)
      setDecision((picked) => (picked === 'add' ? next.recommendation.decision : picked));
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
  const effectiveText = edidOnlyHex(text) ? text : applyHardwareContextOverrides(text, hardware);

  // The result on screen stays as analyzed; a note asks for a new Analyze when the picks change it.
  const setupChanged = Boolean(result) && effectiveText !== analyzedText;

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

  // Forge can render between two state updates, so the gate may outlive the result for one render.
  const showGate = Boolean(result?.analysis && gate && !confirmation && !setupChanged);
  const filingNew =
    Boolean(result?.analysis) && decision === 'new' && !confirmation && !setupChanged;

  const newTicketPart = filingNew && (
    <>
      {result.draft && (
        <TicketPreview
          key={analyzedText}
          text={analyzedText}
          draft={result.draft}
          priorities={result.priorities}
          gate={gate}
          inGate={showGate}
          onCreated={(created) => recordSubmission('new', created)}
          onGateChanged={changeGate}
        />
      )}
      {!result.draft && (
        <Text>
          {showGate
            ? `No rule matched in this log, so a new ticket cannot be created. Choose "${DECISION_LABELS.hold}" instead.`
            : 'No rule matched in this log, so there is nothing to file yet.'}
        </Text>
      )}
    </>
  );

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

      {showGate ? (
        <DecisionGate
          text={analyzedText}
          analysis={result.analysis}
          gate={gate}
          decision={decision}
          onDecisionChange={setDecision}
          onEvidenceAdded={(added) => recordSubmission('add', added)}
          onGateChanged={changeGate}
        >
          {newTicketPart}
        </DecisionGate>
      ) : (
        newTicketPart
      )}

      {confirmation && <CaseConfirmation confirmation={confirmation} />}
      <Box paddingBlockEnd="space.500" />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
