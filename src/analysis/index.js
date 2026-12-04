import { parseLog } from './parser';
import { evaluateStages, stageList, STAGE_IDS } from './stages';
import { evaluateRules } from './rules';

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
  };
}

export { STAGE_IDS };
