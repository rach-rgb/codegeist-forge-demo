import { STAGE } from '../constant/stages';
import { EVENT } from '../constant/events';

/**
 * 이벤트 타임라인 (순수 함수). 화면에서 단계별 시간 흐름을 그릴 수 있게 이벤트를 짧게 줄여 둡니다.
 * 원문(raw)은 넣지 않습니다. 근거 줄 원문은 hits[].evidence 에 있습니다.
 */

/** 이벤트 종류 → 단계. RESUME·ERROR 처럼 단계가 없는 이벤트는 null */
export const EVENT_STAGE = {
  [EVENT.HPD]: STAGE.HPD,
  [EVENT.EDID_READ]: STAGE.EDID,
  [EVENT.MODE_REQUEST]: STAGE.LINK,
  [EVENT.FRL_TRAIN]: STAGE.LINK,
  [EVENT.TMDS_FALLBACK]: STAGE.LINK,
  [EVENT.HDCP_AUTH]: STAGE.HDCP,
  [EVENT.VIDEO]: STAGE.VIDEO,
};

/** 분석 결과에 담는 최대 이벤트 수 (넘으면 앞부분만, truncated 표시) */
const MAX_TIMELINE_EVENTS = 200;

const STATUS_KEYS = ['result', 'state'];

/**
 * @param events parseLog 의 events
 * @param hits evaluateRules 의 결과 (근거 줄 번호로 rules 를 붙입니다)
 * @returns {{ startTime: string|null, events: Array<{ line, time, offsetMs, source, type, stage, status, detail, rules }>, truncated: boolean }}
 */
export function buildTimeline(events = [], hits = [], limit = MAX_TIMELINE_EVENTS) {
  const rulesByLine = new Map();
  for (const hit of hits) {
    for (const e of hit.evidence)
      rulesByLine.set(e.line, [...(rulesByLine.get(e.line) ?? []), hit.id]);
  }
  const start = events[0]?.timeMs ?? 0;
  return {
    startTime: events[0]?.time ?? null,
    truncated: events.length > limit,
    events: events.slice(0, limit).map((e) => {
      const status = STATUS_KEYS.map((k) => e.attrs[k]).find((v) => v !== undefined) ?? null;
      const detail = Object.entries(e.attrs)
        .filter(([k]) => !STATUS_KEYS.includes(k))
        .map(([k, v]) => `${k}=${v}`)
        .join(' ');
      return {
        line: e.line,
        time: e.time,
        offsetMs: e.timeMs - start,
        source: e.source,
        type: e.type,
        stage: EVENT_STAGE[e.type] ?? null,
        status: status === null ? null : String(status).toUpperCase(),
        detail: detail || null,
        rules: rulesByLine.get(e.line) ?? [],
      };
    }),
  };
}

/** 저장 크기를 줄이려고 타임라인을 앞에서부터 n 개로 자릅니다. */
export const trimTimeline = (timeline, n) =>
  timeline && timeline.events.length > n
    ? { ...timeline, events: timeline.events.slice(0, n), truncated: true }
    : timeline;
