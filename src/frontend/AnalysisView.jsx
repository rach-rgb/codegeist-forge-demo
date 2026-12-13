import React, { useMemo, useState } from 'react';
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
import { deriveEnrichedAnalysis, errorLocationText } from '../core/analysis/enriched';
import { parseLog } from '../core/analysis/parser';
import { declaredCableOf } from '../core/analysis/signalTelemetry';
import { ruleById } from '../core/analysis/rules';
import { isPcWindowsCapture } from '../core/analysis/stages';
import { INVOKE } from '../core/constant/invoke';
import { SIGNAL_BASIS_LABELS, STAGE_STATUS } from '../core/constant/stages';
import { VERDICT } from '../core/constant/verdict';
import { EdidSection } from './EdidCheck';
import { ErrorMessage } from './ErrorMessage';
import { StageDiagram } from './StageDiagram';
import {
  BASIS_APPEARANCE,
  CABLE_APPEARANCE,
  PRIORITY_APPEARANCE,
  STATUS_APPEARANCE,
  VERDICT_APPEARANCE,
} from './constant/appearance';

/**
 * Shared analysis presenter used by both the Project Page and the Issue Panel.
 * Order: summary, connection steps, setup, then (expert mode) possible causes and a details block.
 */

/** Summary badge and message per analysis verdict */
const VERDICT_SUMMARY = {
  issue: { badge: 'Issue found' },
  normal: {
    badge: 'Normal',
    text: 'The connection reached video and no problem was found. No ticket needed.',
  },
  unknown: {
    badge: 'Needs a fuller log',
    text: 'No problem was matched, but video never started. Check that the log is complete.',
  },
  empty: { badge: 'No events', text: 'No events were recognized. Check the log format.' },
};

/** Windows PC reports record no video state, so an unknown verdict is not "video never started". */
const PC_REPORT_UNKNOWN_SUMMARY = {
  badge: 'Not enough to judge',
  text: 'No problem was matched. A Windows PC report cannot show whether video came on, so this is not a clean result.',
};

/** Summary when the input holds only a display's EDID and no connection events */
const EDID_ONLY_SUMMARY = {
  badge: 'Display only',
  text: 'Display information was read. Add the connection log to check the connection steps.',
};

/**
 * Badge for a hypothesis. Same color direction everywhere:
 * green = no problem, amber = not conclusive, red = problem indicated.
 */
function hypothesisBadge(h, verdict) {
  if (h.kind === 'pc-blindspot') {
    return h.canRuleOut
      ? { appearance: 'success', text: 'Source device OK' }
      : { appearance: 'moved', text: 'Source device unchecked' };
  }
  if (verdict === VERDICT.NORMAL) return { appearance: 'success', text: 'No fault' };
  return h.canRuleOut
    ? { appearance: 'removed', text: 'Fault indicated' }
    : { appearance: 'moved', text: 'Not conclusive' };
}

const SummarySection = ({ analysis, verifiedLines, errorLocation, edidOnly, expertMode }) => {
  const pcUnknown =
    analysis.verdict === VERDICT.UNKNOWN && isPcWindowsCapture(analysis.header?.capture);
  const summary = edidOnly
    ? EDID_ONLY_SUMMARY
    : pcUnknown
      ? PC_REPORT_UNKNOWN_SUMMARY
      : (VERDICT_SUMMARY[analysis.verdict] ?? VERDICT_SUMMARY.unknown);
  const hits = analysis.hits ?? [];
  const primary = hits[0];
  const rule = primary ? ruleById(primary.id) : null;
  const nextStep = primary ? (primary.repro?.[0] ?? rule?.repro?.[0] ?? null) : null;

  return (
    <Stack space="space.075">
      <Heading as="h4">What is happening on your PC</Heading>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={VERDICT_APPEARANCE[analysis.verdict] ?? 'default'} isBold>
          {summary.badge}
        </Lozenge>
        <Text weight="bold">
          {primary ? (rule?.userText?.headline ?? primary.title) : summary.text}
        </Text>
      </Inline>
      {primary && (
        <>
          {rule?.userText && <Text>{rule.userText.explanation}</Text>}
          {(rule?.userText?.tryFirst ?? nextStep) && (
            <Text>Next step: {rule?.userText?.tryFirst ?? nextStep}</Text>
          )}
          {expertMode && nextStep && <Text size="small">Engineering step: {nextStep}</Text>}
          {expertMode && (
            <>
              <Text size="small">Matched: {primary.title}</Text>
              {errorLocation && <Text>{errorLocationText(errorLocation)}</Text>}
              <Text size="small">
                Based on {verifiedLines} log line(s) · {hits.length} possible cause(s) below
              </Text>
            </>
          )}
        </>
      )}
    </Stack>
  );
};

const HitCard = ({ hit }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={PRIORITY_APPEARANCE[hit.priority] ?? 'default'}>
        {hit.priority} priority
      </Lozenge>
      <Text weight="bold">{hit.title}</Text>
    </Inline>
    <Text>Matched when: {hit.condition}</Text>
    <Text>Typical causes: {hit.causes.join(', ')}</Text>
    <CodeBlock
      language="text"
      showLineNumbers={false}
      text={hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')}
    />
  </Stack>
);

const TopologySection = ({ topology }) => {
  if (!topology) return null;
  const cableAppearance = CABLE_APPEARANCE[topology.cable.status] ?? 'default';

  return (
    <Stack space="space.075">
      <Heading as="h5">Connected devices</Heading>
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

/** One line for the user: the connection and cable as understood from the log and step 1. */
const SetupLine = ({ topology, cable }) => {
  if (!topology) return null;
  // Drop the raw log hint in brackets, e.g. "... PCON (DP_TO_HDMI_PASSIVE)".
  const path = topology.connectionPath.replace(/\s*\([^)]*\)$/, '');
  const { source, sink } = topology;
  return (
    <Stack space="space.025">
      <Text weight="bold">Your connection</Text>
      <Text>
        {source.name} → {path} → {sink.name} {cable ? ` · Cable: ${cable}` : ''}
      </Text>
    </Stack>
  );
};

const PinSignalSection = ({ pinChecks = [] }) => {
  if (!pinChecks.length) return null;
  return (
    <Stack space="space.075">
      <Heading as="h5">Reported signal states</Heading>
      <Text>
        From values in the log, not electrical measurements. Each line shows whether its state was
        reported, inferred from other events, or not in the log.
      </Text>
      <Stack space="space.050">
        {pinChecks.map((item) => (
          <Stack key={item.id} space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge
                appearance={STATUS_APPEARANCE[item.status] ?? 'default'}
                isBold={item.status === STAGE_STATUS.FAIL}
              >
                {item.level}
              </Lozenge>
              <Text weight="bold">{item.pin}</Text>
              {item.basis && (
                <Lozenge appearance={BASIS_APPEARANCE[item.basis] ?? 'default'}>
                  {SIGNAL_BASIS_LABELS[item.basis] ?? item.basis}
                </Lozenge>
              )}
            </Inline>
            <Text>{item.detail}</Text>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
};

const BandwidthSection = ({ bandwidth }) => {
  if (!bandwidth) return null;
  return (
    <Stack space="space.075">
      <Heading as="h5">Video mode check</Heading>
      <Text weight="bold">{bandwidth.verdictHeadline}</Text>
      {bandwidth.actionAdvice && <Text>Suggested next step: {bandwidth.actionAdvice}</Text>}
    </Stack>
  );
};

const ReproRecipeSection = ({ recipe }) => {
  if (!recipe?.lines?.length) return null;
  return (
    <Stack space="space.050">
      <Heading as="h5">How to reproduce</Heading>
      <CodeBlock language="text" showLineNumbers={false} text={recipe.lines.join('\n')} />
    </Stack>
  );
};

const HypothesesSection = ({ hypotheses = [], verdict }) => {
  // Rule candidates are already listed under "Possible causes".
  const others = hypotheses.filter((h) => h.kind !== 'rule');
  if (!others.length) return null;
  return (
    <Stack space="space.100">
      <Heading as="h5">Other possibilities</Heading>
      {others.map((h) => {
        const badge = hypothesisBadge(h, verdict);
        return (
          <Stack key={h.id} space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance={badge.appearance}>{badge.text}</Lozenge>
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
    <Heading as="h5">Evidence check</Heading>
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={baseValidation.passed ? 'success' : 'moved'}>
        {baseValidation.passed ? 'Matches log' : 'Some lines removed'}
      </Lozenge>
      <Text>
        {baseValidation.verifiedLines} cited line(s) found in your log
        {baseValidation.droppedLines
          ? ` · ${baseValidation.droppedLines} line(s) removed because they did not match`
          : ''}
        {baseValidation.uncertainContext
          ? ' · Evidence is limited, so strong conclusions are blocked'
          : ''}
      </Text>
    </Inline>
    <Inline space="space.100" alignBlock="center">
      <LoadingButton isLoading={busy} onClick={onInject}>
        Test an unsupported claim
      </LoadingButton>
      {injected && (
        <Button appearance="subtle" onClick={onClear}>
          Clear test claim
        </Button>
      )}
    </Inline>
    {error && <ErrorMessage>{error}</ErrorMessage>}
    {injected && (
      <Stack space="space.075">
        <CodeBlock language="text" showLineNumbers={false} text={injected.injectedClaim} />
        <SectionMessage appearance="warning" title="Claim blocked by the evidence check">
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
      const response = await invoke(INVOKE.VALIDATE_CLAIM, { text: logText });
      if (response?.error) setError(response.error);
      else if (response?.validation) setInjected(response);
      else setError('The check returned an unexpected response.');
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

/**
 * expertMode off: plain summary, connection steps and setup only.
 * expertMode on: also the matched rule, evidence lines, possible causes and the details block.
 */
export const AnalysisView = ({ analysis, rawText = '', expertMode = false }) => {
  const [showDetails, setShowDetails] = useState(false);
  const {
    effectiveLog,
    errorLocation,
    edid,
    topology,
    pinChecks,
    bandwidth,
    reproRecipe,
    hypotheses,
    validation,
  } = deriveEnrichedAnalysis(analysis, rawText);
  const declaredCable = useMemo(
    () => declaredCableOf(parseLog(effectiveLog).header),
    [effectiveLog],
  );
  // EDID only (no events): show the display sections right away instead of inside the details.
  const edidOnly = !analysis.eventCount && Boolean(edid);

  return (
    <Stack space="space.200">
      <SummarySection
        analysis={analysis}
        verifiedLines={validation.verifiedLines}
        errorLocation={errorLocation}
        edidOnly={edidOnly}
        expertMode={expertMode}
      />

      {edidOnly && (
        <Stack space="space.200">
          <EdidSection edid={edid} />
          <BandwidthSection bandwidth={bandwidth} />
        </Stack>
      )}

      {analysis.stages?.length > 0 && (
        <Stack space="space.075">
          <Heading as="h4">Connection steps</Heading>
          <StageDiagram
            stages={analysis.stages}
            lastOk={analysis.lastOk}
            firstFail={analysis.firstFail}
            hits={expertMode ? analysis.hits : []}
            plain={!expertMode}
          />
          {expertMode && (
            <Text size="small">
              Events read: {analysis.eventCount}
              {analysis.unknownLines?.length
                ? ` · Lines not understood: ${analysis.unknownLines.length}`
                : ''}
            </Text>
          )}
        </Stack>
      )}

      {!edidOnly && <SetupLine topology={topology} cable={declaredCable} />}

      {expertMode && analysis.hits.length > 0 && (
        <Stack space="space.150">
          <Heading as="h4">Possible causes</Heading>
          {analysis.hits.map((hit) => (
            <HitCard key={hit.id} hit={hit} />
          ))}
        </Stack>
      )}

      {expertMode && (
        <Inline>
          <Button appearance="subtle" onClick={() => setShowDetails((v) => !v)}>
            {showDetails ? 'Hide details' : 'Show details'}
          </Button>
        </Inline>
      )}

      {expertMode && showDetails && (
        <Stack space="space.200">
          <TopologySection topology={topology} />
          <PinSignalSection pinChecks={pinChecks} />
          {!edidOnly && <EdidSection edid={edid} />}
          {!edidOnly && <BandwidthSection bandwidth={bandwidth} />}
          <ReproRecipeSection recipe={reproRecipe} />
          <HypothesesSection hypotheses={hypotheses} verdict={analysis.verdict} />
          {effectiveLog && <ValidatorSection logText={effectiveLog} baseValidation={validation} />}
        </Stack>
      )}
    </Stack>
  );
};
