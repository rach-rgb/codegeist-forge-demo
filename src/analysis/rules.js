import { isFail, isHpdHigh, isVideoOn } from './stages';

/**
 * The six analysis rules. Each rule's match(ctx) returns the evidence events when it matches, otherwise null.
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

/** Collects only the HPD events where the state changed (repeats of the same state count once). */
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
      // Every toggle inside the window becomes evidence.
      return toggles.filter(
        (t) => t.timeMs >= toggles[i].timeMs && t.timeMs <= toggles[i].timeMs + HPD_STORM_WINDOW_MS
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
    (e) => e.type === 'EDID_READ' && e.timeMs >= hpd.timeMs && e.timeMs - hpd.timeMs <= EDID_WAIT_MS
  );
  return edid ? null : [hpd];
}

export const RULES = [
  {
    id: 'R1',
    title: 'HPD Storm',
    stage: 'hpd',
    priority: 'High',
    condition: `HPD state changes ${HPD_STORM_TOGGLES} or more times within ${HPD_STORM_WINDOW_MS / 1000}s`,
    causes: ['Poor connector contact', 'Faulty cable', 'Unstable sink power'],
    repro: [
      'Retry with a different certified cable',
      'Retry on another HDMI port of the sink',
      'Plug the sink directly into a wall outlet and retry',
    ],
    match: matchHpdStorm,
  },
  {
    id: 'R2',
    title: 'EDID Read Failure',
    stage: 'edid',
    priority: 'High',
    condition: 'No EDID_READ result is OK (CHECKSUM_FAIL, TIMEOUT, ...)',
    causes: ['Degraded DDC signal quality', 'Corrupted sink EDID'],
    repro: [
      'Read the same sink EDID from a different source device and compare',
      'Swap to a shorter cable to check DDC signal quality',
    ],
    match: matchEdidFail,
  },
  {
    id: 'R3',
    title: 'No Video After FRL Training Failure',
    stage: 'link',
    priority: 'Highest',
    condition: 'FRL_TRAIN failed and no VIDEO ON followed',
    causes: ['Insufficient cable bandwidth (not Ultra High Speed certified)', 'FRL rate negotiation error'],
    repro: [
      'Retry with a certified Ultra High Speed HDMI cable',
      'Lower the source output to 4K60 and check whether video appears without FRL',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchFrlBlack,
  },
  {
    id: 'R4',
    title: 'TMDS Fallback After FRL Failure',
    stage: 'link',
    priority: 'Medium',
    condition: 'FRL_TRAIN failed → TMDS_FALLBACK → VIDEO ON in a lower mode',
    causes: ['Insufficient cable bandwidth (not Ultra High Speed certified)', 'Source FRL settings'],
    repro: [
      'Retry with a certified Ultra High Speed HDMI cable',
      'Lower the source to 4K60 and check without FRL',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchFrlFallback,
  },
  {
    id: 'R5',
    title: 'HDCP Authentication Failure',
    stage: 'hdcp',
    priority: 'High',
    condition: 'HDCP_AUTH result is not OK',
    causes: ['HDCP version mismatch', 'Repeater or splitter in the chain'],
    repro: [
      'Retry with a direct connection, without repeaters or splitters',
      'Check the HDCP version settings on the source and the sink',
    ],
    match: matchHdcpFail,
  },
  {
    id: 'R6',
    title: 'No EDID Read After HPD',
    stage: 'edid',
    priority: 'Medium',
    condition: `No EDID_READ within ${EDID_WAIT_MS / 1000}s after HPD HIGH`,
    causes: ['Source did not react to the hot plug (source-side cause)'],
    repro: ['Check the source driver and firmware versions', 'Reboot the source and reconnect'],
    match: matchNoEdid,
  },
];

const priorityRank = (priority) => {
  const rank = PRIORITY_ORDER.indexOf(priority);
  return rank < 0 ? PRIORITY_ORDER.length : rank;
};

/**
 * Checks every rule and returns the matched rules in priority order.
 * Each returned evidence is an array of evidence events (line number and raw text).
 */
export function evaluateRules(ctx) {
  return RULES.map((rule, order) => {
    const evidence = rule.match(ctx);
    if (!evidence) return null;
    return {
      order,
      hit: {
        id: rule.id,
        title: rule.title,
        stage: rule.stage,
        priority: rule.priority,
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
    .sort((a, b) => priorityRank(a.hit.priority) - priorityRank(b.hit.priority) || a.order - b.order)
    .map(({ hit }) => hit);
}
