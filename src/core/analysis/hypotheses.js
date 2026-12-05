import { parseLog } from './parser';

/**
 * Structured hypothesis builder.
 * Always pairs rule-based failure candidates with:
 *   1. A forced PC / Source hypothesis (detecting source-side telemetry blind spots)
 *   2. A forced Null / Alternative check (preventing premature root-cause lock-in)
 */

export const MIN_CONFIDENT_EVIDENCE = 3;

const RULE_TITLES_EN = {
  R1: 'HPD Storm',
  R2: 'EDID Read Failure',
  R3: 'No Video After FRL Training Failure',
  R4: 'TMDS Fallback After FRL Failure',
  R5: 'HDCP Authentication Failure',
  R6: 'No EDID Read After HPD',
};

const RULE_SUMMARIES_EN = {
  R1: 'Rapid HPD toggles within a 2-second window indicate unstable hot-plug signaling across connector, cable, or sink power.',
  R2: 'All captured EDID_READ attempts failed; DDC channel integrity or sink EDID EEPROM content may be compromised.',
  R3: 'FRL link training failed without subsequent VIDEO ON recovery; link margin or cable bandwidth may not sustain the requested rate.',
  R4: 'FRL link training failed and fell back to lower-bandwidth TMDS mode before VIDEO ON.',
  R5: 'HDCP authentication failed after link bring-up; repeater topology or HDCP version mismatch may block protected output.',
  R6: 'Sink asserted HPD HIGH, but no EDID_READ was observed within 2 seconds.',
};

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
  const hasR6 = (analysis.hits ?? []).some((h) => h.id === 'R6');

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
    !hasR6 && !hasSourceBlindSpot && (analysis.verdict === 'normal' || srcActedAfterFail);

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
    const title = RULE_TITLES_EN[hit.id] ?? hit.title ?? hit.id;
    const summary = RULE_SUMMARIES_EN[hit.id] ?? hit.condition ?? '';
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
  const hasR6 = (analysis.hits ?? []).some((h) => h.id === 'R6');

  if (hasR6) {
    const r6 = analysis.hits.find((h) => h.id === 'R6');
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
  if (analysis.verdict === 'normal') {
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
  const linkStage = (analysis.stages ?? []).find((s) => s.id === 'link');

  if (!primary || evidenceLines.length < MIN_CONFIDENT_EVIDENCE) {
    return {
      id: 'H-NULL-CHECK',
      kind: 'null-check',
      title: 'Insufficient Evidence / Transient Handshake Capture',
      summary: primary
        ? `Top candidate ${primary.id} cites only ${evidenceLines.length} log line(s) (minimum ${MIN_CONFIDENT_EVIDENCE} required). Capture may reflect an incomplete log or transient cable seating.`
        : 'No failure rule matched and VIDEO ON was not observed; the capture is likely truncated or incomplete.',
      canRuleOut: false,
      evidenceLines,
    };
  }

  if (linkStage?.status === 'degraded' || primary.id === 'R4') {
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
