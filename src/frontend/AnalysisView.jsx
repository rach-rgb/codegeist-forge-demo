import React, { useState } from 'react';
import {
  Button,
  CodeBlock,
  Heading,
  Inline,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import {
  buildLabReproRecipe,
  evaluateBandwidthAndCompatibility,
} from '../core/analysis/bandwidthMatrix';
import { validateReport } from '../core/analysis/causalValidator';
import { extractEdidFromEvents } from '../core/analysis/edid';
import { assessSourceCoverage, buildHypotheses } from '../core/analysis/hypotheses';
import { parseLog } from '../core/analysis/parser';
import { derivePinAndSignalCheck, deriveTopologyAndCable } from '../core/analysis/signalTelemetry';
import { StageDiagram } from './StageDiagram';

/**
 * Shared analysis presenter used by both the Project Page and the Issue Panel.
 */

export const STATUS_VIEW = {
  ok: { appearance: 'success', text: 'Passed' },
  degraded: { appearance: 'moved', text: 'Degraded' },
  fail: { appearance: 'removed', text: 'Failed' },
  skipped: { appearance: 'default', text: 'Skipped' },
  missing: { appearance: 'default', text: 'Not reached' },
};

const PRIORITY_APPEARANCE = { Highest: 'removed', High: 'removed', Medium: 'moved' };

const HYPOTHESIS_BADGE = (h) => {
  if (h.kind === 'rule') return { appearance: 'moved', text: 'Rule candidate' };
  if (h.canRuleOut) return { appearance: 'success', text: 'Ruled out' };
  return { appearance: 'removed', text: 'Cannot rule out' };
};

export const StageRow = ({ stages }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    {stages.map((stage, index) => {
      const view = STATUS_VIEW[stage.status] ?? STATUS_VIEW.missing;
      return (
        <Inline key={stage.id} space="space.050" alignBlock="center">
          <Text>{stage.label}</Text>
          <Lozenge appearance={view.appearance} isBold={stage.status === 'fail'}>
            {view.text}
          </Lozenge>
          {index < stages.length - 1 && <Text>→</Text>}
        </Inline>
      );
    })}
  </Inline>
);

export const HitCard = ({ hit }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance={PRIORITY_APPEARANCE[hit.priority] ?? 'default'}>{hit.priority}</Lozenge>
      <Text weight="bold">
        {hit.id} {hit.title}
      </Text>
    </Inline>
    <Text>Condition: {hit.condition}</Text>
    <Text>Candidate causes: {hit.causes.join(', ')}</Text>
    <CodeBlock
      language="text"
      showLineNumbers={false}
      text={hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')}
    />
  </Stack>
);

const TopologySection = ({ topology }) => {
  if (!topology) return null;
  const cableAppearance =
    topology.cable.status === 'verified'
      ? 'success'
      : topology.cable.status === 'suspect'
        ? 'moved'
        : 'default';

  return (
    <Stack space="space.075">
      <Heading as="h4">Connected devices, adapter &amp; cable assessment</Heading>
      <Inline space="space.075" alignBlock="center" shouldWrap>
        <Lozenge appearance="default">{topology.source.kind}</Lozenge>
        <Text weight="bold">{topology.source.name}</Text>
        <Text>→</Text>
        <Lozenge appearance={topology.hasAdapterOrRepeater ? 'moved' : 'default'}>
          {topology.connectionPath}
        </Lozenge>
        <Text>→</Text>
        <Lozenge appearance="default">{topology.sink.kind}</Lozenge>
        <Text weight="bold">{topology.sink.name}</Text>
      </Inline>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={cableAppearance}>{topology.cable.badge}</Lozenge>
        <Text>{topology.cable.summary}</Text>
      </Inline>
    </Stack>
  );
};

const PIN_STATUS_APPEARANCE = {
  ok: 'success',
  degraded: 'moved',
  fail: 'removed',
  skipped: 'default',
  missing: 'default',
};

const PinSignalSection = ({ pinChecks = [] }) => {
  if (!pinChecks.length) return null;
  return (
    <Stack space="space.075">
      <Heading as="h4">
        HDMI pin levels &amp; SCDC signal check (HIGH/LOW &amp; spec voltage bands)
      </Heading>
      <Stack space="space.050">
        {pinChecks.map((item) => (
          <Stack key={item.id} space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge
                appearance={PIN_STATUS_APPEARANCE[item.status] ?? 'default'}
                isBold={item.status === 'fail'}
              >
                {item.level}
              </Lozenge>
              <Text weight="bold">{item.pin}</Text>
              <Text>· {item.voltageBand}</Text>
            </Inline>
            <Text>{item.detail}</Text>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
};

const EdidSection = ({ edid }) => {
  if (!edid) return null;
  const timing = edid.preferredTiming
    ? `${edid.preferredTiming.width}×${edid.preferredTiming.height} @ ${edid.preferredTiming.pixelClockMhz} MHz`
    : 'No DTD timing';
  const hdrLabels = [edid.hdr?.hdr10 ? 'HDR10' : null, edid.hdr?.hlg ? 'HLG' : null].filter(
    Boolean,
  );
  const vrrText = edid.vrr ? `VRR ${edid.vrr.minHz}–${edid.vrr.maxHz} Hz` : 'No VRR';

  return (
    <Stack space="space.050">
      <Heading as="h4">EDID binary inspection ({edid.rawBytes}B)</Heading>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={edid.checksumOk ? 'success' : 'removed'} isBold={!edid.checksumOk}>
          {edid.checksumOk ? 'Checksum OK' : 'Checksum FAIL'}
        </Lozenge>
        <Lozenge appearance={edid.validHeader ? 'default' : 'removed'}>
          {edid.validHeader ? `EDID ${edid.edidVersion ?? '1.4'}` : 'Invalid header'}
        </Lozenge>
        {edid.modelName && <Lozenge appearance="inprogress">Model: {edid.modelName}</Lozenge>}
        {hdrLabels.length > 0 && <Lozenge appearance="new">{hdrLabels.join(' / ')}</Lozenge>}
        {edid.vrr && <Lozenge appearance="success">{vrrText}</Lozenge>}
        {edid.dsc1p2 && <Lozenge appearance="default">DSC 1.2a</Lozenge>}
      </Inline>
      <Text>
        Manufacturer: {edid.manufacturer} · Product: {edid.productCode}
        {edid.modelName ? ` (${edid.modelName})` : ''} · Preferred: {timing}
        {edid.maxTmdsClockMhz ? ` · Max TMDS: ${edid.maxTmdsClockMhz} MHz` : ''}
        {edid.cecPhysicalAddress ? ` · CEC Addr: ${edid.cecPhysicalAddress}` : ''}
        {edid.maxFrl ? ` · HF-VSDB Max FRL: ${edid.maxFrl}` : ' · HF-VSDB Max FRL: not advertised'}
      </Text>
    </Stack>
  );
};

const MATRIX_APPEARANCE = {
  ok: 'success',
  warn: 'moved',
  fail: 'removed',
};

const BandwidthCompatibilitySection = ({ bandwidth }) => {
  if (!bandwidth) return null;
  return (
    <Stack space="space.075">
      <Heading as="h4">HDMI 1.4 / 2.0 / 2.1 bandwidth &amp; switch-path verification</Heading>
      <Text weight="bold">{bandwidth.verdictHeadline}</Text>
      <Text>Recommendation: {bandwidth.actionAdvice}</Text>
      <Stack space="space.050">
        {bandwidth.matrix.map((row) => (
          <Stack key={row.id} space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance={MATRIX_APPEARANCE[row.status] ?? 'default'}>{row.badge}</Lozenge>
              <Text weight="bold">{row.path}</Text>
            </Inline>
            <Text>{row.impact}</Text>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
};

const LabReproRecipeSection = ({ recipe }) => {
  if (!recipe?.lines?.length) return null;
  return (
    <Stack space="space.050">
      <Heading as="h4">Lab reproduction recipe (anti-NTF checklist)</Heading>
      <CodeBlock language="text" showLineNumbers={false} text={recipe.lines.join('\n')} />
    </Stack>
  );
};

const HypothesesSection = ({ hypotheses = [] }) => {
  if (!hypotheses.length) return null;
  return (
    <Stack space="space.100">
      <Heading as="h4">Hypotheses &amp; blind-spot checks ({hypotheses.length})</Heading>
      {hypotheses.map((h) => {
        const badge = HYPOTHESIS_BADGE(h);
        return (
          <Stack key={h.id} space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance={badge.appearance} isBold={!h.canRuleOut && h.kind !== 'rule'}>
                {badge.text}
              </Lozenge>
              <Text weight="bold">{h.title}</Text>
            </Inline>
            <Text>
              {h.summary}
              {h.evidenceLines?.length
                ? ` (Lines: ${h.evidenceLines.map((n) => `L${n}`).join(', ')})`
                : ''}
            </Text>
          </Stack>
        );
      })}
    </Stack>
  );
};

const ValidatorView = ({ baseValidation, injected, busy, error, onInject, onClear }) => (
  <Stack space="space.100">
    <Heading as="h4">Citation &amp; causal guardrail validator</Heading>
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={baseValidation.passed ? 'success' : 'moved'}>
        {baseValidation.passed ? 'Verified' : 'Filtered'}
      </Lozenge>
      <Text>
        {baseValidation.verifiedLines} cited line(s) matched verbatim against raw log
        {baseValidation.droppedLines
          ? ` · ${baseValidation.droppedLines} unverified line(s) dropped`
          : ''}
        {baseValidation.uncertainContext ? ' · Strict causal overclaim guard active' : ''}
      </Text>
    </Inline>
    <Inline space="space.100" alignBlock="center">
      <LoadingButton isLoading={busy} onClick={onInject}>
        Inject unverified causal claim
      </LoadingButton>
      {injected && (
        <Button appearance="subtle" onClick={onClear}>
          Clear demo claim
        </Button>
      )}
    </Inline>
    {error && (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    )}
    {injected && (
      <Stack space="space.075">
        <CodeBlock language="text" showLineNumbers={false} text={injected.injectedClaim} />
        <SectionMessage appearance="warning" title="Blocked by Citation & Causal Validator">
          {injected.validation.violations.map((v) => (
            <Text key={v}>· {v}</Text>
          ))}
        </SectionMessage>
      </Stack>
    )}
  </Stack>
);

/** Runs the server-side claim validator (validateClaim) on demand and shows the result. */
const ValidatorSection = ({ logText, baseValidation }) => {
  const [injected, setInjected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const inject = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await invoke('validateClaim', { text: logText });
      if (response?.error) setError(response.error);
      else if (response?.validation) setInjected(response);
      else setError('Validator resolver returned an unexpected response.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setInjected(null);
    setError(null);
  };

  return (
    <ValidatorView
      baseValidation={baseValidation}
      injected={injected}
      busy={busy}
      error={error}
      onInject={inject}
      onClear={clear}
    />
  );
};

export function deriveEnrichedAnalysis(analysis = {}, rawText = '') {
  const effectiveLog = rawText || analysis.log || '';
  const parsed = effectiveLog
    ? parseLog(effectiveLog)
    : { header: analysis.header ?? {}, events: [] };
  const mergedHeader = Object.keys(parsed.header ?? {}).length
    ? parsed.header
    : (analysis.header ?? {});
  const coverage = assessSourceCoverage(parsed.events, analysis);

  const edid = analysis.edid !== undefined ? analysis.edid : extractEdidFromEvents(parsed.events);
  const topology = deriveTopologyAndCable(mergedHeader, parsed.events, edid, analysis);
  const pinChecks = derivePinAndSignalCheck(mergedHeader, parsed.events, edid);
  const bandwidth = evaluateBandwidthAndCompatibility({
    analysis,
    events: parsed.events,
    edid,
    topology,
  });
  const reproRecipe = buildLabReproRecipe({
    analysis,
    header: mergedHeader,
    events: parsed.events,
    topology,
    bandwidth,
    edid,
  });
  const hypotheses =
    Array.isArray(analysis.hypotheses) && analysis.hypotheses.length > 0
      ? analysis.hypotheses
      : buildHypotheses(analysis, parsed.events);
  // Analyses stored as v2 or earlier (still on sites) have no causalValidation, so compute it here.
  const validation =
    analysis.causalValidation ??
    validateReport({
      hits: analysis.hits ?? [],
      claims: [],
      text: effectiveLog,
      hasSourceBlindSpot: coverage.hasSourceBlindSpot,
    });

  return {
    effectiveLog,
    edid,
    topology,
    pinChecks,
    bandwidth,
    reproRecipe,
    hypotheses,
    validation,
  };
}

export const AnalysisView = ({ analysis, rawText = '', diagramMode = 'svg' }) => {
  const {
    effectiveLog,
    edid,
    topology,
    pinChecks,
    bandwidth,
    reproRecipe,
    hypotheses,
    validation,
  } = deriveEnrichedAnalysis(analysis, rawText);

  return (
    <Stack space="space.200">
      <TopologySection topology={topology} />

      <Stack space="space.075">
        <Heading as="h4">Stage progress</Heading>
        <StageDiagram
          stages={analysis.stages}
          lastOk={analysis.lastOk}
          firstFail={analysis.firstFail}
          mode={diagramMode}
        />
        <Text>
          {analysis.eventCount} recognized event(s)
          {analysis.unknownLines?.length
            ? ` · ${analysis.unknownLines.length} unrecognized line(s)`
            : ''}
        </Text>
      </Stack>

      <PinSignalSection pinChecks={pinChecks} />

      <EdidSection edid={edid} />

      <BandwidthCompatibilitySection bandwidth={bandwidth} />

      {analysis.hits.length > 0 && (
        <Stack space="space.150">
          <Heading as="h4">Candidate causes ({analysis.hits.length})</Heading>
          {analysis.hits.map((hit) => (
            <HitCard key={hit.id} hit={hit} />
          ))}
        </Stack>
      )}

      <LabReproRecipeSection recipe={reproRecipe} />

      <HypothesesSection hypotheses={hypotheses} />

      {effectiveLog && <ValidatorSection logText={effectiveLog} baseValidation={validation} />}
    </Stack>
  );
};
