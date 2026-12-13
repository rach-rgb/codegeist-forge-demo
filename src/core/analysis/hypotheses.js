import { RULE_ID } from '../constant/rules';
import { STAGE, STAGE_STATUS } from '../constant/stages';
import { parseLog } from './parser';
import { minEvidenceOf, ruleById } from './rules';
import { VERDICT } from '../constant/verdict';

/**
 * Structured hypothesis builder.
 * Always pairs rule-based failure candidates with:
 *   1. A forced PC / Source hypothesis (detecting source-side telemetry blind spots)
 *   2. A forced Null / Alternative check (preventing premature root-cause lock-in)
 */

function resolveEvents(eventsOrLog) {
  if (Array.isArray(eventsOrLog)) return eventsOrLog;
  if (typeof eventsOrLog === 'string') return parseLog(eventsOrLog).events;
  if (eventsOrLog && Array.isArray(eventsOrLog.events)) return eventsOrLog.events;
  return [];
}

/**
 * Determines whether the log lacks sufficient source-side (PC/GPU) telemetry
 * to rule out host driver resets (TDR) or OS mode-set failures.
 */
export function assessSourceCoverage(events = [], analysis = {}) {
  const resolved = resolveEvents(events);
  const srcEvents = resolved.filter((e) => e.source === 'SRC');
  const snkEvents = resolved.filter((e) => e.source === 'SNK');
  const srcLines = srcEvents.map((e) => e.line).filter(Number.isInteger);
  const hasR6 = (analysis.hits ?? []).some((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD);

  const meaningfulSrc = srcEvents.filter((e) => e.type !== 'RESUME');
  const hasSourceBlindSpot =
    snkEvents.length > 0 && (srcEvents.length === 0 || meaningfulSrc.length === 0);

  const lastFailLine = resolved
    .filter(
      (e) =>
        String(e.attrs?.result ?? '').toUpperCase() &&
        String(e.attrs?.result ?? '').toUpperCase() !== 'OK',
    )
    .reduce((max, e) => Math.max(max, e.line ?? 0), 0);

  const srcActedAfterFail = srcEvents.some(
    (e) => (e.line ?? 0) > lastFailLine && ['TMDS_FALLBACK', 'MODE_REQUEST'].includes(e.type),
  );

  const canRuleOut =
    !hasR6 && !hasSourceBlindSpot && (analysis.verdict === VERDICT.NORMAL || srcActedAfterFail);

  return {
    srcCount: srcEvents.length,
    snkCount: snkEvents.length,
    srcLines,
    hasSourceBlindSpot,
    canRuleOut,
  };
}

function buildRuleHypotheses(analysis) {
  return (analysis.hits ?? []).map((hit) => {
    const evidenceLines = (hit.evidence ?? []).map((e) => e.line).filter(Number.isInteger);
    const rule = ruleById(hit.id);
    const title = rule?.title ?? hit.title ?? hit.id;
    const summary = rule?.summary ?? hit.condition ?? '';
    return {
      id: `H-${hit.id}`,
      kind: 'rule',
      ruleId: hit.id,
      stage: hit.stage,
      priority: hit.priority,
      title: `${hit.id}: ${title}`,
      summary,
      causes: hit.causes ?? [],
      canRuleOut: false,
      evidenceLines,
    };
  });
}

function buildPcHypothesis(analysis, coverage) {
  const hasR6 = (analysis.hits ?? []).some((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD);

  if (hasR6) {
    const r6 = analysis.hits.find((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD);
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'Source / PC Hot-Plug Handler or GPU Driver Stall',
      summary:
        'Sink asserted HPD HIGH without a follow-up EDID read. Host GPU driver hot-plug interrupt handling or source firmware must be checked.',
      canRuleOut: false,
      evidenceLines: (r6?.evidence ?? []).map((e) => e.line).filter(Number.isInteger),
    };
  }

  const driverReset = analysis.hits?.find((h) => h.id === RULE_ID.SOURCE_DRIVER_RESET);
  if (driverReset) {
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'Source Reported the Failure (Graphics Driver Error)',
      summary:
        'The source logged a graphics driver error right before the picture or connection dropped, so the source side is implicated rather than ruled out.',
      canRuleOut: false,
      evidenceLines: driverReset.evidence.map((e) => e.line).filter(Number.isInteger),
    };
  }

  if (coverage.hasSourceBlindSpot) {
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'PC / Source Blind Spot (GPU TDR or OS Mode-Set Unverified)',
      summary:
        coverage.srcCount === 0
          ? 'Zero SRC events were captured in this log. A host GPU driver reset (TDR), source TX timeout, or OS display mode-set failure cannot be ruled out from sink logs alone.'
          : 'Only host wake/resume was captured without post-handshake SRC telemetry. Host GPU driver timeout or mode-set abort cannot be ruled out.',
      canRuleOut: false,
      evidenceLines: coverage.srcLines,
    };
  }

  if (coverage.canRuleOut) {
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'PC / Source Hang Ruled Out by Active Host Transitions',
      summary:
        'Source actively negotiated mode transitions across the handshake, ruling out a full host OS hang or unresponsive GPU driver.',
      canRuleOut: true,
      evidenceLines: coverage.srcLines,
    };
  }

  return {
    id: 'H-PC-BLINDSPOT',
    kind: 'pc-blindspot',
    title: 'PC / Source TX Margin or Post-Failure Driver State Unverified',
    summary:
      'Source initiated the mode request, but no post-failure host recovery telemetry is present; source TX PHY margin or GPU driver state remains open.',
    canRuleOut: false,
    evidenceLines: coverage.srcLines,
  };
}

function buildNullHypothesis(analysis) {
  if (analysis.verdict === VERDICT.NORMAL) {
    return {
      id: 'H-NULL-CHECK',
      kind: 'null-check',
      title: 'Normal Handshake (No Protocol Fault)',
      summary:
        'Connection reached stable VIDEO ON with zero rule violations; no hardware or firmware defect is indicated.',
      canRuleOut: false,
      evidenceLines: [],
    };
  }

  const primary = analysis.hits?.[0] ?? null;
  const evidenceLines = (primary?.evidence ?? []).map((e) => e.line).filter(Number.isInteger);
  const linkStage = (analysis.stages ?? []).find((s) => s.id === STAGE.LINK);

  const minEvidence = minEvidenceOf(primary);
  if (!primary || evidenceLines.length < minEvidence) {
    return {
      id: 'H-NULL-CHECK',
      kind: 'null-check',
      title: 'Insufficient Evidence / Transient Handshake Capture',
      summary: primary
        ? `Top candidate "${primary.title}" cites only ${evidenceLines.length} log line(s) (minimum ${minEvidence} required). Capture may reflect an incomplete log or transient cable seating.`
        : 'No failure rule matched and VIDEO ON was not observed; the capture is likely truncated or incomplete.',
      canRuleOut: false,
      evidenceLines,
    };
  }

  if (linkStage?.status === STAGE_STATUS.DEGRADED || primary.id === RULE_ID.TMDS_FALLBACK) {
    return {
      id: 'H-NULL-CHECK',
      kind: 'null-check',
      title: 'Expected Bandwidth Fallback on Non-Certified Cable',
      summary:
        'Video output succeeded via TMDS fallback. If an uncertified or HDMI 2.0 cable is attached, stepping down from FRL is expected protocol recovery rather than a device bug.',
      canRuleOut: false,
      evidenceLines,
    };
  }

  return {
    id: 'H-NULL-CHECK',
    kind: 'null-check',
    title: 'Benign / Normal Handshake Ruled Out',
    summary: `Repeated failure events (${evidenceLines.length} verified lines) without full-mode video recovery rule out a normal handshake.`,
    canRuleOut: true,
    evidenceLines,
  };
}

/**
 * Builds the full hypothesis set: matched rule hypotheses + forced PC check + forced Null check.
 * @param {object} analysis Result from analyzeLog()
 * @param {Array|string|object} eventsOrLog Parsed events array or raw log string
 */
export function buildHypotheses(analysis = {}, eventsOrLog = []) {
  const coverage = assessSourceCoverage(eventsOrLog, analysis);
  return [
    ...buildRuleHypotheses(analysis),
    buildPcHypothesis(analysis, coverage),
    buildNullHypothesis(analysis),
  ];
}
