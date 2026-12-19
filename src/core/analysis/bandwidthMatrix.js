import { CABLE_GRADE, hasCableGrade, isCertifiedCable } from '../constant/hardware';
import { DEFAULT_MODE, FRL_GBPS, FRL_MAX_GBPS, HDMI_ID, TMDS_LIMIT } from '../constant/hdmi';
import { RULE_ID } from '../constant/rules';
import { EVENT } from '../constant/events';
import { isFail } from './stages';

const LIM14 = TMDS_LIMIT.HDMI_1_4;
const LIM20 = TMDS_LIMIT.HDMI_2_0;
/** fitsSink 결과(true / false / null=알 수 없음)별 기본 판정 문구 */
const DEFAULT_HEADLINE = {
  true: 'This video mode fits what the display supports.',
  false: 'This video mode needs more than the display supports.',
  null: 'Not enough display information to check this video mode.',
};
/** EDID 만으로 가능 여부를 볼 대표 모드 (로그가 없을 때) */
const COMMON_MODES = [
  '1920x1080@60',
  '1920x1080@120',
  '2560x1440@144',
  '3840x2160@60',
  '3840x2160@120',
  '3840x2160@144',
  '7680x4320@60',
];

/**
 * HDMI 1.4 / 2.0 / 2.1 Pixel Clock & Bandwidth Calculator,
 * Trigger Detector, and Lab Reproduction Recipe.
 *
 * Pure functions only (no @forge/api or I/O).
 */

const CHROMA_FACTOR = {
  RGB: 1.0,
  '4:4:4': 1.0,
  '4:2:2': 0.667,
  '4:2:0': 0.5,
};

export function parseModeString(mode = '') {
  const match = String(mode ?? '').match(/^(\d+)x(\d+)@(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return {
    width: Number(match[1]),
    height: Number(match[2]),
    hz: Number(match[3]),
  };
}

/**
 * Calculates required pixel clock (MHz) and link bandwidth (Gbps, TMDS 8b/10b equivalent)
 * using CTA-861 / CVT-RB blanking totals.
 */
export function calculateModeBandwidth({ mode = DEFAULT_MODE, bpc = 8, colorFormat = 'RGB' } = {}) {
  const parsed = parseModeString(mode);
  if (!parsed) return null;

  const { width, height, hz } = parsed;
  let hTotal;
  let vTotal;

  if (width === 3840 && height === 2160) {
    hTotal = 4400;
    vTotal = 2250;
  } else if (width === 1920 && height === 1080) {
    hTotal = 2200;
    vTotal = 1125;
  } else {
    hTotal = width + 160;
    vTotal = Math.round(height * 1.035);
  }

  const pixelClockMhz = Number(((hTotal * vTotal * hz) / 1e6).toFixed(2));
  const chroma = CHROMA_FACTOR[colorFormat] ?? 1.0;
  const payloadGbps = Number(((pixelClockMhz / 1000) * 3 * bpc * chroma).toFixed(2));
  const tmdsGbps = Number((payloadGbps * 1.25).toFixed(2));

  let requiredSpec = 'HDMI 2.1 (FRL)';
  if (pixelClockMhz <= LIM14.clockMhz && tmdsGbps <= LIM14.gbps) requiredSpec = 'HDMI 1.4';
  else if (pixelClockMhz <= LIM20.clockMhz && tmdsGbps <= LIM20.gbps) requiredSpec = 'HDMI 2.0';

  return {
    mode: `${width}x${height}@${hz}`,
    width,
    height,
    hz,
    bpc,
    colorFormat,
    pixelClockMhz,
    payloadGbps,
    tmdsGbps,
    requiredSpec,
  };
}

export function inferSinkSpec(edid, events = []) {
  if (edid?.maxFrl) {
    const maxGbps = FRL_GBPS[edid.maxFrl] ?? FRL_MAX_GBPS;
    return {
      id: HDMI_ID.V2_1,
      label: `HDMI 2.1 FRL (${edid.maxFrl}, ${maxGbps} Gbps)`,
      maxClockMhz: edid.maxTmdsClockMhz ?? LIM20.clockMhz,
      maxGbps,
      fromEdid: true,
    };
  }
  const maxFrlAttr = events.find((e) => e.attrs?.max_frl)?.attrs.max_frl;
  if (maxFrlAttr) {
    const rate = `${String(maxFrlAttr).toUpperCase()}×4`;
    const maxGbps = FRL_GBPS[rate] ?? FRL_MAX_GBPS;
    return {
      id: HDMI_ID.V2_1,
      label: `HDMI 2.1 FRL (${rate}, ${maxGbps} Gbps)`,
      maxClockMhz: LIM20.clockMhz,
      maxGbps,
      fromEdid: false,
    };
  }
  if (edid?.maxTmdsClockMhz >= 590) {
    return {
      id: HDMI_ID.V2_0,
      label: `HDMI 2.0 (${edid.maxTmdsClockMhz} MHz / ${LIM20.gbps} Gbps)`,
      maxClockMhz: edid.maxTmdsClockMhz,
      maxGbps: LIM20.gbps,
      fromEdid: true,
    };
  }
  if (edid?.present || edid?.hdmiVsdbPresent || edid?.maxTmdsClockMhz) {
    const clk = edid?.maxTmdsClockMhz ?? LIM14.clockMhz;
    return {
      id: HDMI_ID.V1_4,
      label: `HDMI 1.4 (${clk} MHz / ${LIM14.gbps} Gbps)`,
      maxClockMhz: clk,
      maxGbps: LIM14.gbps,
      fromEdid: true,
    };
  }
  return {
    id: HDMI_ID.UNKNOWN,
    label: 'Unknown (no valid EDID cap read)',
    maxClockMhz: null,
    maxGbps: null,
    fromEdid: false,
  };
}

/** 이 모드가 싱크 포트 한도 안에 드는지. 한도를 모르면 null */
export function fitsSink(mode, sinkSpec) {
  if (!mode || sinkSpec.maxGbps === null) return null;
  if (mode.tmdsGbps > sinkSpec.maxGbps) return false;
  // FRL 은 픽셀 클럭이 TMDS 클럭 한도에 묶이지 않습니다.
  if (sinkSpec.id === HDMI_ID.V2_1 || sinkSpec.maxClockMhz === null) return true;
  return mode.pixelClockMhz <= sinkSpec.maxClockMhz;
}

/**
 * 로그 없이 EDID 만으로: 싱크 포트가 광고하는 한도와 대표 모드별(8bpc / 10bpc RGB) 가능 여부.
 * 대역폭은 표준 블랭킹으로 계산한 추정치입니다.
 */
export function evaluateEdidModes(edid) {
  const sinkSpec = inferSinkSpec(edid, []);
  const modes = COMMON_MODES.map((mode) => {
    const req8 = calculateModeBandwidth({ mode, bpc: 8 });
    const req10 = calculateModeBandwidth({ mode, bpc: 10 });
    const fits8bpc = fitsSink(req8, sinkSpec);
    return {
      mode: req8.mode,
      pixelClockMhz: req8.pixelClockMhz,
      gbps8bpc: req8.tmdsGbps,
      fits8bpc,
      gbps10bpc: req10.tmdsGbps,
      fits10bpc: fitsSink(req10, sinkSpec),
      needsDsc: fits8bpc === false && Boolean(edid?.dsc1p2),
    };
  });
  return { sinkSpec, modes };
}

/** Rules for a failed high-speed (FRL) link; their own advice is already about the cable. */
const LINK_FAIL_RULES = [RULE_ID.NO_VIDEO_AFTER_FRL, RULE_ID.TMDS_FALLBACK];
const isLinkFailHit = (hit) => LINK_FAIL_RULES.includes(hit?.id);

/** The log records no video mode request, so none is assumed. */
const NO_MODE_HEADLINE = 'The log does not show which video mode was requested.';

/** What to do about the cable after a failed high-speed link, going by what is declared about it. */
function cableAdviceFor(header) {
  if (isCertifiedCable(header))
    return 'The cable is labeled Ultra High Speed. Try a second certified cable and another port, and remove any adapter.';
  if (hasCableGrade(header, CABLE_GRADE.HIGH))
    return `The cable is labeled ${header.cable}, which is not rated for this mode. Use a certified Ultra High Speed HDMI cable.`;
  return 'Try a certified Ultra High Speed HDMI cable (48 Gbps).';
}

/**
 * Evaluates whether the requested video mode fits the display's advertised limits.
 * actionAdvice is null when no change is needed.
 */
export function evaluateBandwidthAndCompatibility({
  analysis = {},
  events = [],
  edid = null,
  header = {},
} = {}) {
  const modeStr = analysis.requestedMode ?? null;

  const hdrActive = Boolean(edid?.hdr?.hdr10 || edid?.hdr?.hlg);
  const dscSupported = Boolean(edid?.dsc1p2);

  const req8 = modeStr && calculateModeBandwidth({ mode: modeStr, bpc: 8, colorFormat: 'RGB' });
  const req10 = modeStr && calculateModeBandwidth({ mode: modeStr, bpc: 10, colorFormat: 'RGB' });
  const sinkSpec = inferSinkSpec(edid, events);
  const hitIds = (analysis.hits ?? []).map((h) => h.id);

  const deepColorOffSuspect =
    Boolean(edid?.checksumOk) &&
    !edid?.hfVsdbPresent &&
    (edid?.preferredTiming?.width >= 3840 || (req8 && req8.tmdsGbps > LIM14.gbps)) &&
    sinkSpec.id === HDMI_ID.V1_4;

  const fits = fitsSink(req8, sinkSpec);
  let verdictHeadline = req8 ? DEFAULT_HEADLINE[fits] : NO_MODE_HEADLINE;
  let actionAdvice = null;
  let adviceAboutCable = false;

  if (req8) {
    if (sinkSpec.id === HDMI_ID.V1_4 && req8.tmdsGbps > LIM14.gbps) {
      verdictHeadline = `Requested ${req8.mode} (${req8.pixelClockMhz} MHz, ${req8.tmdsGbps} Gbps) exceeds sink port EDID limit (${sinkSpec.label}).`;
      actionAdvice = deepColorOffSuspect
        ? 'Before replacing cables, enable "HDMI Ultra HD Deep Color / Input Signal Plus" in the display OSD menu, or switch to an HDMI 2.0/2.1 port.'
        : 'Replacing the cable will NOT enable this mode on an HDMI 1.4-capped port. Move to an HDMI 2.0/2.1 input or lower resolution/refresh rate.';
    } else if (sinkSpec.id === HDMI_ID.V2_0 && req8.tmdsGbps > LIM20.gbps) {
      verdictHeadline = `Requested ${req8.mode} (${req8.pixelClockMhz} MHz, ${req8.tmdsGbps} Gbps) exceeds sink HDMI 2.0 limit (${LIM20.gbps} Gbps).`;
      actionAdvice = `Cable swap alone cannot exceed the sink port ${LIM20.gbps} Gbps cap. Use DisplayPort or step down to 4K@60Hz 8bpc (17.82 Gbps).`;
    } else if (
      hitIds.some((id) => LINK_FAIL_RULES.includes(id)) &&
      sinkSpec.id === HDMI_ID.V2_1 &&
      req8.tmdsGbps > LIM20.gbps
    ) {
      verdictHeadline = `Requested ${req8.mode} needs HDMI 2.1: about ${req8.tmdsGbps} Gbps, estimated for 8-bit RGB. The display supports ${sinkSpec.label}.`;
      actionAdvice = cableAdviceFor(header);
      adviceAboutCable = true;
    } else if (
      hdrActive &&
      req10 &&
      req10.tmdsGbps > LIM20.gbps &&
      req8.tmdsGbps <= LIM20.gbps &&
      sinkSpec.id === HDMI_ID.V2_0
    ) {
      verdictHeadline = `8bpc fits HDMI 2.0 (${req8.tmdsGbps} Gbps), but 10bpc HDR pushes demand to ${req10.tmdsGbps} Gbps (>${LIM20.gbps} Gbps).`;
      actionAdvice = 'Disable HDR (stay 8bpc) or use YCbCr 4:2:0 to remain stable over HDMI 2.0.';
    }
  }

  return {
    requested: req8,
    requested10bpc: req10,
    sinkSpec,
    deepColorOffSuspect,
    verdictHeadline,
    actionAdvice,
    // The cable advice repeats the next step when a failed link is also the main finding.
    actionAdviceShown: adviceAboutCable && isLinkFailHit(analysis.hits?.[0]) ? null : actionAdvice,
    features: {
      modelName: edid?.modelName ?? null,
      hdr10: Boolean(edid?.hdr?.hdr10),
      hlg: Boolean(edid?.hdr?.hlg),
      vrr: edid?.vrr ?? null,
      dsc1p2: dscSupported,
    },
  };
}

/**
 * Automatically detects reproduction trigger & builds a 5-line Lab Reproduction Recipe.
 */
export function buildLabReproRecipe({
  analysis = {},
  header = {},
  events = [],
  topology = null,
  bandwidth = null,
  edid = null,
  errorLocation = null,
  plainResult = null,
} = {}) {
  const hasResume = events.some((e) => e.type === EVENT.RESUME);
  const hasHdcp = events.some((e) => e.type === EVENT.HDCP_AUTH);
  const hasModeReq = events.some((e) => e.type === EVENT.MODE_REQUEST);

  let trigger = events.some((e) => e.type === EVENT.HPD) ? 'Display connected' : 'Not in the log';
  if (hasResume) trigger = 'Resume from sleep';
  else if (hasHdcp) trigger = 'Protected content start';
  else if (hasModeReq) trigger = 'Display mode or refresh rate change';

  // The same moment and starting point as the "First failure" line on the screen.
  const since = errorLocation?.trigger;
  const failsAfter = since ? ` · Fails ${since.seconds}s after the ${since.label}` : '';

  const sinkModel = edid?.modelName || topology?.sink?.name || 'Unspecified Sink';
  const primary = analysis.hits?.[0];
  const failCodes = [
    ...new Set(
      events
        .map((e) => e.attrs?.reason || e.attrs?.code || (isFail(e) ? e.attrs.result : null))
        .filter(Boolean),
    ),
  ].slice(0, 4);

  const frequency = header.frequency || null;

  const requested = bandwidth?.requested;
  const features = bandwidth?.features;
  const supported = [
    features?.hdr10 ? 'HDR10' : null,
    features?.vrr ? `VRR ${features.vrr.minHz}-${features.vrr.maxHz} Hz` : null,
    features?.dsc1p2 ? 'DSC' : null,
  ].filter(Boolean);
  const modeText = requested
    ? `${requested.mode} (${requested.pixelClockMhz} MHz, about ${requested.tmdsGbps} Gbps at 8-bit RGB)`
    : 'Not in the log';

  // After a failed high-speed link the advice is already the next step, so the recipe asks for a comparison.
  const linkFailed = (analysis.hits ?? []).some(isLinkFailHit);
  const compare = linkFailed
    ? 'Repeat with another certified Ultra High Speed cable and change nothing else.'
    : (bandwidth?.actionAdvice ??
      primary?.repro?.[0] ??
      'Repeat with another cable and change nothing else.');

  const recipe = {
    trigger,
    frequency,
    failOffsetSec: since?.seconds ?? null,
    lines: [
      `1. Connection: ${topology?.source?.name ?? 'Source'} → ${topology?.connectionPath ?? 'Direct'} → ${sinkModel}${header.port ? ` (${header.port})` : ''}${header.sink_fw ? ` · FW ${header.sink_fw}` : ''}`,
      `2. Video mode: ${modeText}${supported.length ? ` · Display supports ${supported.join(', ')}` : ''}`,
      `3. When: ${trigger}${frequency ? ` · How often: ${frequency}` : ''}${header.timing ? ` · Usually: ${header.timing}` : ''}${failsAfter}`,
      `4. Expected result: ${primary?.title ?? analysis.verdict}${failCodes.length ? ` (${failCodes.join(', ')})` : ''}`,
      `5. Compare: ${compare}`,
    ],
  };
  // The same lines with the result in everyday words and without failure codes.
  const plainResultLine = `4. Expected result: ${plainResult ?? 'No known problem'}`;
  return { ...recipe, plainLines: recipe.lines.map((l, i) => (i === 3 ? plainResultLine : l)) };
}
