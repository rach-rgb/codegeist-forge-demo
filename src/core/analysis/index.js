import { validateReport } from './causalValidator';
import { extractEdidFromEvents, parseEdidHex } from './edid';
import { assessSourceCoverage, buildHypotheses } from './hypotheses';
import { parseLog } from './parser';
import { RULE_ID } from '../constant/rules';
import { STAGE_STATUS } from '../constant/stages';
import { evaluateStages, observableStagesOf, STAGES } from './stages';
import { evaluateRules, referenceModeRequest } from './rules';
import { buildTimeline } from './timeline';
import { validateEvidence } from './validator';
import { VERDICT } from '../constant/verdict';

/**
 * 로그 텍스트 하나를 분석합니다. 순수 함수이고 저장하지 않습니다.
 *
 * verdict
 *   issue     규칙이 하나 이상 걸림 → 티켓 발행 가능
 *   normal    규칙 없이 VIDEO ON 도달 → 티켓 불필요
 *   unknown   규칙도 없고 VIDEO ON 도 없음 → 로그가 부족함
 *   empty     인식한 이벤트가 없음
 */
export function analyzeLog(text) {
  const parsed = parseLog(text);
  const { events, unknownLines } = parsed;
  // 머리줄 "# edid=<hex>" 는 EDID 해석(edid)으로만 쓰고, 기기 정보(header)에는 넣지 않습니다.
  const { edid: edidHex, ...header } = parsed.header;
  // 사용자가 직접 붙인 "# edid=<hex>" 가 로그 안의 EDID 덤프보다 먼저입니다. 이벤트가 없어도 해석합니다.
  const headerEdid = edidHex ? parseEdidHex(edidHex) : null;
  if (events.length === 0) {
    return {
      verdict: VERDICT.EMPTY,
      header,
      eventCount: 0,
      unknownLines,
      stages: STAGES.map((s) => ({ ...s, status: STAGE_STATUS.MISSING })),
      lastOk: null,
      firstFail: null,
      hits: [],
      requestedMode: null,
      timeline: buildTimeline([]),
      edid: headerEdid,
    };
  }

  // 로그 출처(# capture=)로 볼 수 없는 단계는 규칙과 단계 판정에서 실패로 세지 않습니다.
  const observable = observableStagesOf(header.capture);
  const edid = headerEdid ?? extractEdidFromEvents(events);
  const hits = evaluateRules({ events, header, edid, observable });
  const hpdStorm = hits.some((h) => h.id === RULE_ID.HPD_STORM);
  const { stages, lastOk, firstFail, videoOn } = evaluateStages(events, { hpdStorm, observable });

  let verdict = VERDICT.UNKNOWN;
  if (hits.length > 0) verdict = VERDICT.ISSUE;
  else if (videoOn) verdict = VERDICT.NORMAL;

  return {
    verdict,
    header,
    eventCount: events.length,
    unknownLines,
    stages,
    lastOk,
    firstFail,
    hits,
    requestedMode: referenceModeRequest(events)?.attrs.mode ?? null,
    timeline: buildTimeline(events, hits),
    edid,
  };
}

/**
 * 인과 주장 검사 요약 (validateReport). 기존 validation(근거 줄 확인)과 다른 필드입니다.
 * 소스(PC) 쪽 이벤트가 없거나 근거가 얇으면 uncertainContext 가 true 이고, 단정적 원인 주장은 막힙니다.
 */
function causalSummary(hits, text, hasSourceBlindSpot) {
  const report = validateReport({ hits, claims: [], text, hasSourceBlindSpot });
  return {
    passed: report.passed,
    verifiedLines: report.verifiedLines,
    droppedLines: report.droppedLines,
    uncertainContext: report.uncertainContext,
    hasSourceBlindSpot,
    violations: report.violations,
  };
}

/**
 * 분석 + Validator. 화면 미리보기, 판정 게이트, Jira 쓰기, Rovo action 이 모두 이 결과를 씁니다
 * (그래서 화면에 보인 근거와 티켓에 들어간 근거가 같습니다).
 * - validation: 근거 줄 확인 결과 (근거마다 verified: true)
 * - hypotheses: 규칙 가설 + 강제 PC(소스) 가설 + 강제 Null 가설
 * - causalValidation: 인과 주장 검사 요약 (PC 블라인드 스팟, 얇은 근거)
 */
export function analyzeAndValidate(text) {
  const analysis = analyzeLog(text);
  const { hits, validation } = validateEvidence(analysis.hits, text);
  const checked = {
    ...analysis,
    hits,
    verdict:
      analysis.verdict === VERDICT.ISSUE && !hits.length ? VERDICT.UNKNOWN : analysis.verdict,
    validation,
  };
  const { events } = parseLog(text);
  const coverage = assessSourceCoverage(events, checked);
  return {
    ...checked,
    hypotheses: buildHypotheses(checked, events),
    causalValidation: causalSummary(hits, text, coverage.hasSourceBlindSpot),
  };
}
