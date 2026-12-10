import {
  EDID_WAIT_MS,
  HPD_STORM_TOGGLES,
  HPD_STORM_WINDOW_MS,
  MAX_EVIDENCE_LINES,
  PRIORITY,
  PRIORITY_ORDER,
  RULE_ID,
} from '../constant/rules';
import { STAGE } from '../constant/stages';
import { isFail, isHpdHigh, isVideoOn } from './stages';

/**
 * 분석 규칙 6개. 각 규칙의 match(ctx) 는 걸리면 근거 이벤트 배열을, 아니면 null 을 돌려줍니다.
 * ctx = { events, header }
 */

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

/** R1 과 같은 기준(HPD_STORM_WINDOW_MS 안에 HPD_STORM_TOGGLES 번 이상)의 HPD 폭주 구간. 없으면 null */
export function findHpdStorm(events) {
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

const matchHpdStorm = ({ events }) => findHpdStorm(events);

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

/** 규칙 정의: 단계, 우선순위, 제목·조건·설명(가설 요약)·원인 후보·재현 제안 문구, 검사 함수. */
export const RULES = [
  {
    id: RULE_ID.HPD_STORM,
    stage: STAGE.HPD,
    priority: PRIORITY.HIGH,
    title: 'HPD Storm',
    condition: `HPD state changes ${HPD_STORM_TOGGLES} or more times within ${HPD_STORM_WINDOW_MS / 1000}s`,
    summary: `Rapid HPD toggles within a ${HPD_STORM_WINDOW_MS / 1000}-second window indicate unstable hot-plug signaling across connector, cable, or sink power.`,
    causes: ['Poor connector contact', 'Faulty cable', 'Unstable sink power'],
    repro: [
      'Retry with a different certified cable',
      'Retry on another HDMI port of the sink',
      'Plug the sink directly into a wall outlet and retry',
    ],
    match: matchHpdStorm,
  },
  {
    id: RULE_ID.EDID_FAIL,
    stage: STAGE.EDID,
    priority: PRIORITY.HIGH,
    title: 'EDID Read Failure',
    condition: 'No EDID_READ result is OK (CHECKSUM_FAIL, TIMEOUT, ...)',
    summary:
      'All captured EDID_READ attempts failed; DDC channel integrity or sink EDID EEPROM content may be compromised.',
    causes: ['Degraded DDC signal quality', 'Corrupted sink EDID'],
    repro: [
      'Read the same sink EDID from a different source device and compare',
      'Check DDC signal quality with a shorter cable',
    ],
    match: matchEdidFail,
  },
  {
    id: RULE_ID.NO_VIDEO_AFTER_FRL,
    stage: STAGE.LINK,
    priority: PRIORITY.HIGHEST,
    title: 'No Video After FRL Training Failure',
    condition: 'FRL_TRAIN failed and no VIDEO ON followed',
    summary:
      'FRL link training failed without subsequent VIDEO ON recovery; link margin or cable bandwidth may not sustain the requested rate.',
    causes: [
      'Insufficient cable bandwidth (not Ultra High Speed certified)',
      'FRL rate negotiation error',
    ],
    repro: [
      'Retry with a certified Ultra High Speed HDMI cable',
      'Lower the source output to 4K60 and check whether video appears without FRL',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchFrlBlack,
  },
  {
    id: RULE_ID.TMDS_FALLBACK,
    stage: STAGE.LINK,
    priority: PRIORITY.MEDIUM,
    title: 'TMDS Fallback After FRL Failure',
    condition: 'FRL_TRAIN failed → TMDS_FALLBACK → VIDEO ON in a lower mode',
    summary: 'FRL link training failed and fell back to lower-bandwidth TMDS mode before VIDEO ON.',
    causes: [
      'Insufficient cable bandwidth (not Ultra High Speed certified)',
      'Source FRL settings',
    ],
    repro: [
      'Retry with a certified Ultra High Speed HDMI cable',
      'Lower the source to 4K60 and check without FRL',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchFrlFallback,
  },
  {
    id: RULE_ID.HDCP_FAIL,
    stage: STAGE.HDCP,
    priority: PRIORITY.HIGH,
    title: 'HDCP Authentication Failure',
    condition: 'HDCP_AUTH result is not OK',
    summary:
      'HDCP authentication failed after link bring-up; repeater topology or HDCP version mismatch may block protected output.',
    causes: ['HDCP version mismatch', 'Repeater or splitter in the chain'],
    repro: [
      'Retry with a direct connection, without repeaters or splitters',
      'Check the HDCP version settings on the source and the sink',
    ],
    match: matchHdcpFail,
  },
  {
    id: RULE_ID.NO_EDID_AFTER_HPD,
    stage: STAGE.EDID,
    priority: PRIORITY.MEDIUM,
    title: 'No EDID Read After HPD',
    condition: `No EDID_READ within ${EDID_WAIT_MS / 1000}s after HPD HIGH`,
    summary: `Sink asserted HPD HIGH, but no EDID_READ was observed within ${EDID_WAIT_MS / 1000} seconds.`,
    causes: ['Source did not react to the hot plug (source-side cause)'],
    repro: ['Check the source driver and firmware versions', 'Reboot the source and reconnect'],
    match: matchNoEdid,
  },
];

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
        title: rule.title,
        condition: rule.condition,
        causes: rule.causes,
        repro: rule.repro,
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
