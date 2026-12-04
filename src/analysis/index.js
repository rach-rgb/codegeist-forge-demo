import { parseLog } from './parser';
import { evaluateStages, stageList, STAGE_IDS } from './stages';
import { evaluateRules } from './rules';
import { buildTimeline } from './timeline';
import { validateEvidence } from './validator';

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
  const { header, events, unknownLines } = parseLog(text);
  if (events.length === 0) {
    return {
      verdict: 'empty',
      header,
      eventCount: 0,
      unknownLines,
      stages: stageList().map((s) => ({ ...s, status: 'missing' })),
      lastOk: null,
      firstFail: null,
      hits: [],
      requestedMode: null,
      timeline: buildTimeline([]),
    };
  }

  const hits = evaluateRules({ events, header });
  const hpdStorm = hits.some((h) => h.id === 'R1');
  const { stages, lastOk, firstFail, videoOn } = evaluateStages(events, { hpdStorm });

  let verdict = 'unknown';
  if (hits.length > 0) verdict = 'issue';
  else if (videoOn) verdict = 'normal';

  return {
    verdict,
    header,
    eventCount: events.length,
    unknownLines,
    stages,
    lastOk,
    firstFail,
    hits,
    requestedMode: events.find((e) => e.type === 'MODE_REQUEST')?.attrs.mode ?? null,
    timeline: buildTimeline(events, hits),
  };
}

/**
 * 분석 + Validator. 화면 미리보기, 판정 게이트, Jira 쓰기가 모두 이 결과를 씁니다
 * (그래서 화면에 보인 근거와 티켓에 들어간 근거가 같습니다).
 * analysis.validation 에 확인 결과가 들어가고, 근거마다 verified: true 가 붙습니다.
 */
export function analyzeAndValidate(text) {
  const analysis = analyzeLog(text);
  const { hits, validation } = validateEvidence(analysis.hits, text);
  return {
    ...analysis,
    hits,
    verdict: analysis.verdict === 'issue' && !hits.length ? 'unknown' : analysis.verdict,
    validation,
  };
}

export { STAGE_IDS };
