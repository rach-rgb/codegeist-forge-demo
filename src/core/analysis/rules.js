import {
  DEFAULT_MIN_EVIDENCE,
  EDID_WAIT_MS,
  HPD_STORM_TOGGLES,
  HPD_STORM_WINDOW_MS,
  MAX_EVIDENCE_LINES,
  PRIORITY,
  PRIORITY_ORDER,
  RESUME_FAIL_WINDOW_MS,
  RULE_ID,
  SOURCE_ERROR_EFFECT_MS,
} from '../constant/rules';
import { isCertifiedCable } from '../constant/hardware';
import { STAGE, STAGE_IDS } from '../constant/stages';
import { calculateModeBandwidth, fitsSink, inferSinkSpec } from './bandwidthMatrix';
import { isFail, isHpdHigh, isLinkTrained, isVideoOn } from './stages';

/**
 * 분석 규칙. 각 규칙의 match(ctx) 는 걸리면 근거 이벤트 배열을, 아니면 null 을 돌려줍니다.
 * ctx = { events, header, edid, observable }
 * requires: 규칙이 판정하려면 로그에 보여야 하는 단계. 로그 출처(# capture=)로 볼 수 없으면 검사하지 않습니다
 *   (예: EDID 읽기를 남기지 않는 PC 로그에서 "HPD 뒤 EDID 없음" 오탐 방지).
 * minEvidence: 판정 게이트가 새 티켓을 권하는 데 필요한 근거 줄 수 (없으면 DEFAULT_MIN_EVIDENCE).
 *   근거가 본래 2줄인 규칙(R7–R9)은 2로 둡니다.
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
  if (fails.length === 0 || isLinkTrained(events)) return null;
  const afterFirstFail = events.slice(events.indexOf(fails[0]));
  if (afterFirstFail.some(isVideoOn)) return null;
  return [...fails, ...ofType(afterFirstFail, 'TMDS_FALLBACK')];
}

function matchFrlFallback({ events }) {
  const fails = frlFails(events);
  if (fails.length === 0 || isLinkTrained(events)) return null;
  const start = events.indexOf(fails[0]);
  const fallbackAt = firstIndex(events, (e, i) => i > start && e.type === 'TMDS_FALLBACK');
  if (fallbackAt < 0) return null;
  const video = events.find((e, i) => i > fallbackAt && isVideoOn(e));
  if (!video) return null;
  const request = referenceModeRequest(events);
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

const upper = (value) => String(value ?? '').toUpperCase();
const isVideoOff = (event) => event.type === 'VIDEO' && upper(event.attrs.state) === 'OFF';
const isHpdLow = (event) => event.type === 'HPD' && upper(event.attrs.state) === 'LOW';
const sourceErrors = (events) => events.filter((e) => e.type === 'ERROR' && e.source === 'SRC');

/**
 * R9: 소스(PC) 쪽 드라이버 오류. 오류 뒤 SOURCE_ERROR_EFFECT_MS 안에 화면이 꺼지거나 연결이 끊겼거나,
 * 같은 소스 오류가 두 번 이상이면 걸립니다. 근거는 오류 줄과 그 결과 줄(또는 반복된 오류 줄)입니다.
 */
function matchSourceDriverReset({ events }) {
  const errors = sourceErrors(events);
  for (const error of errors) {
    const effect = events.find(
      (e) =>
        e.line > error.line &&
        e.timeMs - error.timeMs <= SOURCE_ERROR_EFFECT_MS &&
        (isVideoOff(e) || isHpdLow(e)),
    );
    if (effect) return [error, effect];
    const repeat = errors.find(
      (e) => e.line > error.line && upper(e.attrs.code) === upper(error.attrs.code),
    );
    if (repeat) return [error, repeat];
  }
  return null;
}

/**
 * R7: 절전 복귀 뒤 RESUME_FAIL_WINDOW_MS 안에 화면이 꺼지거나 연결이 끊기고 그 뒤로 화면이 다시 켜지지 않음.
 * 더 구체적인 원인 규칙(R1–R3, R5, R9)이 걸리면 그 규칙에 맡깁니다. RESUME 한 줄만으로는 걸리지 않습니다.
 */
function matchNoVideoAfterResume(ctx) {
  const { events } = ctx;
  const specific = [
    matchHpdStorm,
    matchEdidFail,
    matchFrlBlack,
    matchHdcpFail,
    matchSourceDriverReset,
  ];
  if (specific.some((match) => match(ctx))) return null;
  for (const resume of ofType(events, 'RESUME')) {
    const failure = events.find(
      (e) =>
        e.line > resume.line &&
        e.timeMs - resume.timeMs <= RESUME_FAIL_WINDOW_MS &&
        (isVideoOff(e) || isHpdLow(e)),
    );
    if (failure && !events.some((e) => e.line > failure.line && isVideoOn(e)))
      return [resume, failure];
  }
  return null;
}

/** 모드 문자열(예: 3840x2160@120)의 픽셀 클럭(MHz). 읽을 수 없으면 null */
const pixelClockOf = (mode) =>
  mode ? (calculateModeBandwidth({ mode, bpc: 8 })?.pixelClockMhz ?? null) : null;

/** 요청 뒤에 그 모드 이상으로 화면이 켜졌는지. 모드를 비교할 수 없으면 켜진 것으로 봅니다. */
function isModeMet(events, request) {
  const requested = pixelClockOf(request.attrs.mode);
  return events.some((e) => {
    if (e.line <= request.line || !isVideoOn(e)) return false;
    const shown = pixelClockOf(e.attrs.mode);
    return !requested || !shown || shown >= requested;
  });
}

/**
 * 판정의 기준이 되는 MODE_REQUEST: 끝내 채워지지 않은 첫 요청. 모두 채워졌으면 마지막 요청
 * (사용자가 직접 모드를 낮춘 경우). 요청이 없으면 null
 */
export function referenceModeRequest(events) {
  const requests = ofType(events, 'MODE_REQUEST').filter((e) => e.attrs.mode);
  return requests.find((request) => !isModeMet(events, request)) ?? requests.at(-1) ?? null;
}

/**
 * R8: FRL 링크 훈련 기록 없이(그러면 R3/R4 가 맡음) 요청한 모드보다 낮은 모드로 화면이 켜졌거나,
 * 요청한 모드가 디스플레이 EDID 의 포트 한도를 넘어 화면이 켜지지 않음. 근거는 이벤트 줄(요청과 결과)만 씁니다.
 */
function matchModeDowngrade({ events, edid }) {
  if (ofType(events, 'FRL_TRAIN').length) return null;
  const request = referenceModeRequest(events);
  const requested = pixelClockOf(request?.attrs.mode);
  if (!requested) return null;
  const after = events.filter((e) => e.line > request.line);
  const video = after.find((e) => isVideoOn(e) && e.attrs.mode);
  if (video) {
    const shown = pixelClockOf(video.attrs.mode);
    return shown && shown < requested ? [request, video] : null;
  }
  if (after.some(isVideoOn) || !edid) return null;
  const overLimit =
    fitsSink(calculateModeBandwidth({ mode: request.attrs.mode, bpc: 8 }), inferSinkSpec(edid)) ===
    false;
  const off = after.find(isVideoOff);
  return overLimit && off ? [request, off] : null;
}

/**
 * 규칙 정의: 단계, 우선순위, 제목·조건·설명(가설 요약)·원인 후보·재현 제안 문구, 검사 함수.
 * userText: 일반 사용자에게 보여 주는 쉬운 말 (headline 한 줄, explanation 한두 문장, tryFirst 먼저 해볼 일 한 줄). 화면이 ruleById 로 읽습니다.
 */
export const RULES = [
  {
    id: RULE_ID.HPD_STORM,
    requires: [STAGE.HPD],
    stage: STAGE.HPD,
    priority: PRIORITY.HIGH,
    title: 'HPD Storm',
    userText: {
      headline: 'The connection keeps dropping and reconnecting',
      explanation:
        'Your PC and the display repeatedly lose and regain contact, so the picture flickers or goes black.',
      tryFirst: 'Press the cable in firmly at both ends, or try another HDMI cable or port.',
    },
    condition: `HPD state changes ${HPD_STORM_TOGGLES} or more times within ${HPD_STORM_WINDOW_MS / 1000}s`,
    summary: `Rapid HPD toggles within a ${HPD_STORM_WINDOW_MS / 1000}-second window indicate unstable hot-plug signaling across connector, cable, or sink power.`,
    causes: ['Poor connector contact', 'Faulty cable', 'Unstable display power'],
    repro: [
      'Retry with a different certified cable',
      'Retry on another HDMI port of the display',
      'Plug the display directly into a wall outlet and retry',
    ],
    match: matchHpdStorm,
  },
  {
    id: RULE_ID.EDID_FAIL,
    requires: [STAGE.EDID],
    stage: STAGE.EDID,
    priority: PRIORITY.HIGH,
    title: 'EDID Read Failure',
    userText: {
      headline: 'Your PC can’t read the display’s information',
      explanation:
        'The display is connected but did not tell your PC which resolutions it supports, so you may get a basic or wrong picture.',
      tryFirst: 'Try another HDMI cable or port, then restart the display and your PC.',
    },
    condition: 'No EDID_READ result is OK (CHECKSUM_FAIL, TIMEOUT, ...)',
    summary:
      'All captured EDID_READ attempts failed; DDC channel integrity or sink EDID EEPROM content may be compromised.',
    causes: ['Degraded DDC signal quality', 'Corrupted display EDID'],
    repro: [
      'Read the EDID of the same display from another PC or player and compare',
      'Check DDC signal quality with a shorter cable',
    ],
    match: matchEdidFail,
  },
  {
    id: RULE_ID.NO_VIDEO_AFTER_FRL,
    requires: [STAGE.LINK],
    stage: STAGE.LINK,
    priority: PRIORITY.HIGHEST,
    title: 'No Video After FRL Training Failure',
    userText: {
      headline: 'The screen stays black after the high-speed link failed',
      explanation:
        'Your PC and the display could not agree on a high-speed signal, so no picture appeared.',
      tryFirst:
        'Try a certified Ultra High Speed HDMI cable, or lower the resolution or refresh rate.',
    },
    // Used instead of the lines above when the cable is already a certified one.
    whenCertified: {
      tryFirst:
        'Try a second certified cable or another HDMI port, or lower the resolution or refresh rate.',
      causes: ['Faulty cable, port or adapter', 'FRL rate negotiation error'],
      repro: [
        'Retry with a second certified Ultra High Speed HDMI cable',
        'Lower the output to 4K60 and check whether video appears without FRL',
        'Repeat sleep/resume 5 times and record the reproduction rate',
      ],
    },
    condition: 'FRL_TRAIN failed, no VIDEO ON followed and no later training succeeded',
    summary:
      'FRL link training failed without subsequent VIDEO ON recovery; link margin or cable bandwidth may not sustain the requested rate.',
    causes: [
      'Insufficient cable bandwidth (not Ultra High Speed certified)',
      'FRL rate negotiation error',
    ],
    repro: [
      'Retry with a certified Ultra High Speed HDMI cable',
      'Lower the output to 4K60 and check whether video appears without FRL',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchFrlBlack,
  },
  {
    id: RULE_ID.TMDS_FALLBACK,
    requires: [STAGE.LINK],
    stage: STAGE.LINK,
    priority: PRIORITY.MEDIUM,
    title: 'TMDS Fallback After FRL Failure',
    userText: {
      headline: 'The connection fell back to a slower mode',
      explanation:
        'The high-speed link failed, so your PC switched to a basic mode with a lower resolution or refresh rate.',
      tryFirst: 'Try a certified Ultra High Speed HDMI cable, then restart your PC.',
    },
    whenCertified: {
      tryFirst: 'Try a second certified cable or another HDMI port, then restart your PC.',
      causes: ['Faulty cable, port or adapter', 'FRL settings on the PC or player'],
      repro: [
        'Retry with a second certified Ultra High Speed HDMI cable',
        'Lower the output to 4K60 and check without FRL',
        'Repeat sleep/resume 5 times and record the reproduction rate',
      ],
    },
    condition: 'FRL_TRAIN failed → TMDS_FALLBACK → VIDEO ON in a lower mode',
    summary: 'FRL link training failed and fell back to lower-bandwidth TMDS mode before VIDEO ON.',
    causes: [
      'Insufficient cable bandwidth (not Ultra High Speed certified)',
      'FRL settings on the PC or player',
    ],
    repro: [
      'Retry with a certified Ultra High Speed HDMI cable',
      'Lower the output to 4K60 and check without FRL',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchFrlFallback,
  },
  {
    id: RULE_ID.HDCP_FAIL,
    requires: [STAGE.HDCP],
    stage: STAGE.HDCP,
    priority: PRIORITY.HIGH,
    title: 'HDCP Authentication Failure',
    userText: {
      headline: 'Protected content can’t be shown',
      explanation:
        'Your PC and the display could not finish the copy-protection check, so the picture may go blank or be limited.',
      tryFirst: 'Reconnect the cable, try another HDMI port, and avoid adapters or splitters.',
    },
    condition: 'HDCP_AUTH result is not OK',
    summary:
      'HDCP authentication failed after link bring-up; repeater topology or HDCP version mismatch may block protected output.',
    causes: ['HDCP version mismatch', 'Repeater or splitter in the chain'],
    repro: [
      'Retry with a direct connection, without repeaters or splitters',
      'Check the HDCP version settings on the PC or player and on the display',
    ],
    match: matchHdcpFail,
  },
  {
    id: RULE_ID.NO_EDID_AFTER_HPD,
    requires: [STAGE.HPD, STAGE.EDID],
    stage: STAGE.EDID,
    priority: PRIORITY.MEDIUM,
    title: 'No EDID Read After HPD',
    userText: {
      headline: 'The display connected but sent no information',
      explanation:
        'Your PC detected the display but never received its details, so the list of resolutions may be missing.',
      tryFirst: 'Unplug the cable and plug it back in, or try another HDMI port.',
    },
    condition: `No EDID_READ within ${EDID_WAIT_MS / 1000}s after HPD HIGH`,
    summary: `Sink asserted HPD HIGH, but no EDID_READ was observed within ${EDID_WAIT_MS / 1000} seconds.`,
    causes: ['The PC or player did not react when the display connected'],
    repro: [
      'Check the driver and firmware versions of the PC or player',
      'Restart the PC or player and reconnect',
    ],
    match: matchNoEdid,
  },
  {
    id: RULE_ID.SOURCE_DRIVER_RESET,
    requires: [],
    minEvidence: 2,
    stage: STAGE.VIDEO,
    priority: PRIORITY.HIGH,
    title: 'Source Graphics Driver Reset',
    userText: {
      headline: 'Your PC’s graphics driver reset',
      explanation:
        'The graphics driver reported an error and the picture dropped right after. This log does not point to the display.',
      tryFirst:
        'Update the graphics driver, or roll back to the previous one if the problem started after an update.',
    },
    condition: `A source (SRC) ERROR followed within ${SOURCE_ERROR_EFFECT_MS / 1000}s by video off or hot-plug low, or the same source error twice`,
    summary:
      'The source reported a graphics driver error and the picture or connection dropped right after; the display side is not implicated by this log.',
    causes: [
      'Graphics driver reset or timeout on the PC',
      'Driver or firmware regression on the PC or player',
    ],
    repro: [
      'Check the graphics driver version and whether it changed recently',
      'Roll back or update the graphics driver and repeat the same steps',
      'Repeat sleep/resume 5 times and record the reproduction rate',
    ],
    match: matchSourceDriverReset,
  },
  {
    id: RULE_ID.NO_VIDEO_AFTER_RESUME,
    requires: [STAGE.VIDEO],
    minEvidence: 2,
    stage: STAGE.VIDEO,
    priority: PRIORITY.HIGH,
    title: 'No Video After Resume',
    userText: {
      headline: 'No picture after waking from sleep',
      explanation: 'Your PC woke up but the display did not come back.',
      tryFirst: 'Wake the display with a key press, then try unplugging and replugging the cable.',
    },
    condition: `After RESUME, video turned off or hot-plug went low within ${RESUME_FAIL_WINDOW_MS / 1000}s and video did not come back`,
    summary:
      'The source woke from sleep but the picture did not come back; the log does not show a more specific cause.',
    causes: [
      'The PC or player did not restore the picture after waking',
      'Display stayed in standby and did not answer after resume',
    ],
    repro: [
      'Repeat sleep/resume 5 times and record the reproduction rate',
      'Retry with the display set to stay awake (no deep standby) and compare',
      'Check the graphics driver version and whether it changed recently',
    ],
    match: matchNoVideoAfterResume,
  },
  {
    id: RULE_ID.MODE_DOWNGRADE,
    requires: [STAGE.VIDEO],
    minEvidence: 2,
    stage: STAGE.VIDEO,
    priority: PRIORITY.MEDIUM,
    title: 'Video Mode Lower Than Requested',
    userText: {
      headline: 'The picture runs in a lower mode than requested',
      explanation:
        'Your PC asked for more than the connection or the display input could carry, so it uses a lower resolution or color setting.',
      tryFirst:
        'Turn on the display’s enhanced HDMI setting for this input, or try another HDMI port.',
    },
    condition:
      'Without FRL training: video came on in a lower mode than requested, or the requested mode is over the display port limit and video stayed off',
    summary:
      "The source asked for a mode the link or the display port did not carry; the display's input setting or port version usually limits it.",
    causes: [
      'Display input set to a compatibility mode (enhanced HDMI or deep color setting off)',
      'Display port or cable limited to an older HDMI version',
    ],
    repro: [
      "Turn on the display's enhanced HDMI or deep color setting for this input and retry",
      'Move the cable to an HDMI 2.0/2.1 input of the display and retry',
      'Retry with a certified Premium or Ultra High Speed HDMI cable',
    ],
    whenCertified: {
      repro: [
        "Turn on the display's enhanced HDMI or deep color setting for this input and retry",
        'Move the cable to an HDMI 2.0/2.1 input of the display and retry',
        'Retry with a second certified Ultra High Speed HDMI cable',
      ],
    },
    match: matchModeDowngrade,
  },
];

export const ruleById = (id) => RULES.find((rule) => rule.id === id) ?? null;

/**
 * 이 규칙 판정에 필요한 최소 근거 줄 수. 판정 게이트·인과 주장 검사·가설 카드가 같은 값을 씁니다.
 * 저장된 이전 분석의 hit 에는 값이 없으므로 규칙 정의에서 찾습니다.
 */
export const minEvidenceOf = (hit) =>
  hit?.minEvidence ?? ruleById(hit?.id)?.minEvidence ?? DEFAULT_MIN_EVIDENCE;

const priorityRank = (priority) => {
  const rank = PRIORITY_ORDER.indexOf(priority);
  return rank < 0 ? PRIORITY_ORDER.length : rank;
};

/**
 * 모든 규칙을 검사해 걸린 규칙을 우선순위 순으로 돌려줍니다.
 * 반환값의 evidence 는 근거 이벤트(줄 번호·원문) 배열입니다.
 */
export function evaluateRules(ctx) {
  const observable = ctx.observable ?? STAGE_IDS;
  return RULES.map((rule, order) => {
    if (!rule.requires.every((stage) => observable.includes(stage))) return null;
    const evidence = rule.match(ctx);
    if (!evidence) return null;
    const advice = (isCertifiedCable(ctx.header) && rule.whenCertified) || {};
    return {
      order,
      hit: {
        id: rule.id,
        stage: rule.stage,
        priority: rule.priority,
        minEvidence: rule.minEvidence ?? DEFAULT_MIN_EVIDENCE,
        title: rule.title,
        condition: rule.condition,
        causes: advice.causes ?? rule.causes,
        repro: advice.repro ?? rule.repro,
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
