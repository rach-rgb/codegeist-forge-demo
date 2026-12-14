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
      title: 'Your PC may not be reacting to the display',
      summary:
        'The display signaled it was connected, but its information was never read. Check the graphics driver or firmware of the PC or player.',
      canRuleOut: false,
      evidenceLines: (r6?.evidence ?? []).map((e) => e.line).filter(Number.isInteger),
    };
  }

  const driverReset = analysis.hits?.find((h) => h.id === RULE_ID.SOURCE_DRIVER_RESET);
  if (driverReset) {
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'The PC reported a graphics driver error',
      summary:
        'The error came right before the picture or connection dropped, so the PC side is a likely cause.',
      canRuleOut: false,
      evidenceLines: driverReset.evidence.map((e) => e.line).filter(Number.isInteger),
    };
  }

  if (coverage.hasSourceBlindSpot) {
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'The log does not show what the PC did',
      summary:
        coverage.srcCount === 0
          ? 'Nothing from the PC or player is in this log, so a graphics driver reset or a failed mode change there cannot be ruled out.'
          : 'Only waking from sleep was recorded on the PC side, so a graphics driver problem there cannot be ruled out.',
      canRuleOut: false,
      evidenceLines: coverage.srcLines,
    };
  }

  if (coverage.canRuleOut) {
    return {
      id: 'H-PC-BLINDSPOT',
      kind: 'pc-blindspot',
      title: 'The PC did not freeze',
      summary:
        'The PC kept changing modes after the failure, so it was not frozen and its graphics driver was still responding.',
      canRuleOut: true,
      evidenceLines: coverage.srcLines,
    };
  }

  return {
    id: 'H-PC-BLINDSPOT',
    kind: 'pc-blindspot',
    title: 'The PC side is still open',
    summary:
      'The PC asked for the mode, but nothing shows what it did after the failure. Its output signal or graphics driver could still be the cause.',
    canRuleOut: false,
    evidenceLines: coverage.srcLines,
  };
}

function buildNullHypothesis(analysis) {
  if (analysis.verdict === VERDICT.NORMAL) {
    return {
      id: 'H-NULL-CHECK',
      kind: 'null-check',
      title: 'No problem found',
      summary: 'The picture came on and stayed on. Nothing points to a hardware or firmware fault.',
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
      title: 'Not enough in the log',
      summary: primary
        ? `Top candidate "${primary.title}" cites only ${evidenceLines.length} log line(s) (minimum ${minEvidence} required). The log may be incomplete, or the cable may have been loose for a moment.`
        : 'No known problem was found, but the picture never came on. The log is probably cut off or incomplete.',
      canRuleOut: false,
      evidenceLines,
    };
  }

  if (linkStage?.status === STAGE_STATUS.DEGRADED || primary.id === RULE_ID.TMDS_FALLBACK) {
    return {
      id: 'H-NULL-CHECK',
      kind: 'null-check',
      title: 'A lower mode can be normal',
      summary:
        'When the cable, port or adapter cannot carry the full speed, stepping down is expected and is not by itself a device fault.',
      canRuleOut: false,
      evidenceLines,
    };
  }

  return {
    id: 'H-NULL-CHECK',
    kind: 'null-check',
    title: 'This is not a normal connection',
    summary: `Repeated failure events (${evidenceLines.length} log lines), and the picture did not come back in full.`,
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
