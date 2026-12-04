import { parseLog } from './parser';
import { evaluateStages, STAGES } from './stages';
import { evaluateRules } from './rules';

/**
 * Analyzes one log text. Pure function; stores nothing.
 *
 * verdict
 *   issue     at least one rule matched → a ticket can be filed
 *   normal    no rule matched and VIDEO ON was reached → no ticket needed
 *   unknown   no rule matched and no VIDEO ON → the log is not enough
 *   empty     no recognized events
 */
export function analyzeLog(text) {
  const { header, events, unknownLines } = parseLog(text);
  if (events.length === 0) {
    return {
      verdict: 'empty',
      header,
      eventCount: 0,
      unknownLines,
      stages: STAGES.map((s) => ({ ...s, status: 'missing' })),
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

export { STAGES };
