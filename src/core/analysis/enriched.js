import { ruleById } from './rules';
import { buildLabReproRecipe, evaluateBandwidthAndCompatibility } from './bandwidthMatrix';
import { validateReport } from './causalValidator';
import { extractEdidFromEvents } from './edid';
import { assessSourceCoverage, buildHypotheses } from './hypotheses';
import { parseLog } from './parser';
import { derivePinAndSignalCheck, deriveTopologyAndCable } from './signalTelemetry';
import { isFail, isHpdHigh, stageLabel } from './stages';

/** Longest unbroken value shown from a log line */
const SHOWN_VALUE_CHARS = 32;

/** 실패 직전의 계기로 보는 이벤트 → 문구 (가까운 계기 하나를 고릅니다) */
const TRIGGER_LABELS = {
  RESUME: 'resume from sleep',
  HPD: 'hot-plug',
  MODE_REQUEST: 'mode request',
};

const isFailureEvent = (event) =>
  isFail(event) ||
  event.type === 'ERROR' ||
  (event.type === 'VIDEO' && String(event.attrs.state ?? '').toUpperCase() === 'OFF');
const isTrigger = (event) =>
  event.type === 'RESUME' || event.type === 'MODE_REQUEST' || isHpdHigh(event);

/**
 * 오류 위치: 규칙 근거 중 처음 실패한 줄, 그 단계, 그리고 직전 계기(절전 복귀·핫플러그·모드 요청)에서 걸린 시간.
 * 긴 로그에서 어디서 끊겼는지 맨 위에 보여주기 위한 값입니다. 걸린 규칙이 없으면 null.
 * @returns {{ line, time, stage, stageLabel, totalLines, trigger: { label, line, seconds } | null } | null}
 */
export function locateFirstFailure(hits = [], events = [], totalLines = 0) {
  const byLine = new Map(events.map((e) => [e.line, e]));
  const cited = hits.flatMap((hit) =>
    (hit.evidence ?? []).map((ev) => ({ hit, event: byLine.get(ev.line) })),
  );
  const candidates = cited.filter((c) => c.event).sort((a, b) => a.event.line - b.event.line);
  const first = candidates.find((c) => isFailureEvent(c.event)) ?? candidates[0];
  if (!first) return null;
  const before = events.filter((e) => e.line < first.event.line && isTrigger(e));
  const trigger = before.at(-1) ?? null;
  return {
    line: first.event.line,
    time: first.event.time,
    stage: first.hit.stage,
    stageLabel: stageLabel(first.hit.stage),
    totalLines,
    trigger: trigger
      ? {
          label: TRIGGER_LABELS[trigger.type],
          line: trigger.line,
          seconds: Number(((first.event.timeMs - trigger.timeMs) / 1000).toFixed(2)),
        }
      : null,
  };
}

/** 오류 위치 한 줄 문구 (화면·티켓 공용). 위치가 없으면 null */
export function errorLocationText(location) {
  if (!location) return null;
  const since = location.trigger
    ? `, ${location.trigger.seconds} s after the ${location.trigger.label} on line ${location.trigger.line}`
    : '';
  return `First failure: line ${location.line} of ${location.totalLines} (${location.time}${since}) · ${location.stageLabel} stage`;
}

/**
 * 분석 결과에 연결 구성·핀 점검·대역폭 판정·재현 레시피를 덧붙입니다. 순수 함수입니다.
 * 화면(AnalysisView), Jira 티켓 본문(ticket.js), Rovo/MCP 응답(solution.js)이 같은 값을 씁니다.
 * @param analysis analyzeAndValidate 결과 (저장된 이전 버전 분석도 받습니다)
 * @param {string} rawText 원본 로그. 없으면 analysis.log 를 씁니다.
 */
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
    header: mergedHeader,
  });
  const reproRecipe = buildLabReproRecipe({
    analysis,
    header: mergedHeader,
    events: parsed.events,
    topology,
    bandwidth,
    edid,
    errorLocation: locateFirstFailure(analysis.hits, parsed.events),
    plainResult: ruleById(analysis.hits?.[0]?.id)?.userText?.headline,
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

  const errorLocation = locateFirstFailure(
    analysis.hits ?? [],
    parsed.events,
    effectiveLog ? effectiveLog.split(/\r?\n/).length : 0,
  );

  return {
    effectiveLog,
    errorLocation,
    edid,
    topology,
    pinChecks,
    bandwidth,
    reproRecipe,
    hypotheses,
    validation,
  };
}

/** A log line for the screen: a long unbroken value (an EDID dump) is cut so it stays inside the page. */
export const shortLogLine = (raw = '') =>
  String(raw).replace(
    new RegExp(`(\\S{${SHOWN_VALUE_CHARS}})\\S{${SHOWN_VALUE_CHARS},}`, 'g'),
    '$1…',
  );
