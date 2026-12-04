import { t } from '../../i18n';
import { isFail, isHpdHigh, isVideoOn } from './stages';

/**
 * 분석 규칙 6개. 각 규칙의 match(ctx) 는 걸리면 근거 이벤트 배열을, 아니면 null 을 돌려줍니다.
 * ctx = { events, header }
 */

export const PRIORITY_ORDER = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

const HPD_STORM_WINDOW_MS = 2000;
const HPD_STORM_TOGGLES = 6;
const EDID_WAIT_MS = 2000;
const MAX_EVIDENCE_LINES = 20;

const ofType = (events, type) => events.filter((e) => e.type === type);
const firstIndex = (events, predicate) => events.findIndex(predicate);
const frlFails = (events) => ofType(events, 'FRL_TRAIN').filter(isFail);

/** HPD 상태가 바뀐 이벤트만 모읍니다 (같은 상태가 반복되면 하나로 봅니다). */
export function hpdToggles(events) {
  const toggles = [];
  let previous = null;
  for (const event of ofType(events, 'HPD')) {
    const state = String(event.attrs.state ?? '').toUpperCase();
    if (state && state !== previous) {
      toggles.push(event);
      previous = state;
    }
  }
  return toggles;
}

function matchHpdStorm({ events }) {
  const toggles = hpdToggles(events);
  for (let i = 0; i + HPD_STORM_TOGGLES - 1 < toggles.length; i += 1) {
    const end = toggles[i + HPD_STORM_TOGGLES - 1];
    if (end.timeMs - toggles[i].timeMs <= HPD_STORM_WINDOW_MS) {
      // 창 안에 들어오는 전환을 모두 근거로 씁니다.
      return toggles.filter(
        (t) => t.timeMs >= toggles[i].timeMs && t.timeMs <= toggles[i].timeMs + HPD_STORM_WINDOW_MS,
      );
    }
  }
  return null;
}

function matchEdidFail({ events }) {
  const reads = ofType(events, 'EDID_READ');
  const failed = reads.filter(isFail);
  if (failed.length === 0 || failed.length < reads.length) return null;
  return failed;
}

function matchFrlBlack({ events }) {
  const fails = frlFails(events);
  if (fails.length === 0) return null;
  const afterFirstFail = events.slice(events.indexOf(fails[0]));
  if (afterFirstFail.some(isVideoOn)) return null;
  return [...fails, ...ofType(afterFirstFail, 'TMDS_FALLBACK')];
}

function matchFrlFallback({ events }) {
  const fails = frlFails(events);
  if (fails.length === 0) return null;
  const start = events.indexOf(fails[0]);
  const fallbackAt = firstIndex(events, (e, i) => i > start && e.type === 'TMDS_FALLBACK');
  if (fallbackAt < 0) return null;
  const video = events.find((e, i) => i > fallbackAt && isVideoOn(e));
  if (!video) return null;
  const request = ofType(events, 'MODE_REQUEST')[0];
  return [request, ...fails, events[fallbackAt], video].filter(Boolean);
}

function matchHdcpFail({ events }) {
  const failed = ofType(events, 'HDCP_AUTH').filter(isFail);
  return failed.length > 0 ? failed : null;
}

function matchNoEdid({ events }) {
  if (matchHpdStorm({ events })) return null;
  const hpd = events.find(isHpdHigh);
  if (!hpd) return null;
  const edid = events.find(
    (e) =>
      e.type === 'EDID_READ' && e.timeMs >= hpd.timeMs && e.timeMs - hpd.timeMs <= EDID_WAIT_MS,
  );
  return edid ? null : [hpd];
}

/**
 * 규칙 정의. 제목·조건·원인 후보·재현 제안 문구는 카탈로그(rule.<id>.*)에 있고
 * 여기에는 언어와 무관한 값만 둡니다. conditionParams 는 조건 문구의 {자리} 값입니다.
 */
export const RULES = [
  {
    id: 'R1',
    stage: 'hpd',
    priority: 'High',
    conditionParams: { seconds: HPD_STORM_WINDOW_MS / 1000, toggles: HPD_STORM_TOGGLES },
    match: matchHpdStorm,
  },
  { id: 'R2', stage: 'edid', priority: 'High', match: matchEdidFail },
  { id: 'R3', stage: 'link', priority: 'Highest', match: matchFrlBlack },
  { id: 'R4', stage: 'link', priority: 'Medium', match: matchFrlFallback },
  { id: 'R5', stage: 'hdcp', priority: 'High', match: matchHdcpFail },
  {
    id: 'R6',
    stage: 'edid',
    priority: 'Medium',
    conditionParams: { seconds: EDID_WAIT_MS / 1000 },
    match: matchNoEdid,
  },
];

/** 규칙 문구 (현재 요청 언어): { title, condition, causes, repro } */
export function ruleText(rule) {
  return {
    title: t(`rule.${rule.id}.title`),
    condition: t(`rule.${rule.id}.condition`, rule.conditionParams),
    causes: t(`rule.${rule.id}.causes`),
    repro: t(`rule.${rule.id}.repro`),
  };
}

export const ruleById = (id) => RULES.find((rule) => rule.id === id) ?? null;

const priorityRank = (priority) => {
  const rank = PRIORITY_ORDER.indexOf(priority);
  return rank < 0 ? PRIORITY_ORDER.length : rank;
};

/**
 * 모든 규칙을 검사해 걸린 규칙을 우선순위 순으로 돌려줍니다.
 * 반환값의 evidence 는 근거 이벤트(줄 번호·원문) 배열입니다.
 */
export function evaluateRules(ctx) {
  return RULES.map((rule, order) => {
    const evidence = rule.match(ctx);
    if (!evidence) return null;
    return {
      order,
      hit: {
        id: rule.id,
        stage: rule.stage,
        priority: rule.priority,
        ...ruleText(rule),
        evidence: evidence
          .slice()
          .sort((a, b) => a.line - b.line)
          .slice(0, MAX_EVIDENCE_LINES)
          .map(({ line, time, raw }) => ({ line, time, raw })),
      },
    };
  })
    .filter(Boolean)
    .sort(
      (a, b) => priorityRank(a.hit.priority) - priorityRank(b.hit.priority) || a.order - b.order,
    )
    .map(({ hit }) => hit);
}
