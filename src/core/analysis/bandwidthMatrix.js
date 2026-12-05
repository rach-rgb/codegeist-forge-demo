import { DEFAULT_MODE, FRL_GBPS, FRL_MAX_GBPS, HDMI_ID, TMDS_LIMIT } from '../constant/hdmi';
import { RULE_ID } from '../constant/rules';

const LIM14 = TMDS_LIMIT.HDMI_1_4;
const LIM20 = TMDS_LIMIT.HDMI_2_0;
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
 * 5-Path Compatibility & Side-Effect Matrix, Trigger Detector, and Lab Reproduction Recipe.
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

function inferSinkSpec(edid, events = []) {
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
function fitsSink(mode, sinkSpec) {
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

/**
 * Evaluates bandwidth fit and builds the 5-path compatibility & side-effect matrix.
 */
export function evaluateBandwidthAndCompatibility({
  analysis = {},
  events = [],
  edid = null,
  topology = null,
} = {}) {
  const modeStr =
    analysis.requestedMode ||
    (edid?.preferredTiming
      ? `${edid.preferredTiming.width}x${edid.preferredTiming.height}@60`
      : DEFAULT_MODE);

  const hdrActive = Boolean(edid?.hdr?.hdr10 || edid?.hdr?.hlg);
  const vrrActive = Boolean(edid?.vrr);
  const dscSupported = Boolean(edid?.dsc1p2);

  const req8 = calculateModeBandwidth({ mode: modeStr, bpc: 8, colorFormat: 'RGB' });
  const req10 = calculateModeBandwidth({ mode: modeStr, bpc: 10, colorFormat: 'RGB' });
  const sinkSpec = inferSinkSpec(edid, events);
  const hitIds = (analysis.hits ?? []).map((h) => h.id);

  const deepColorOffSuspect =
    Boolean(edid?.checksumOk) &&
    !edid?.hfVsdbPresent &&
    (edid?.preferredTiming?.width >= 3840 || (req8 && req8.tmdsGbps > LIM14.gbps)) &&
    sinkSpec.id === HDMI_ID.V1_4;

  let verdictHeadline = 'Mode fits within detected link specification.';
  let actionAdvice = 'No bandwidth downgrade required.';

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
      (hitIds.includes(RULE_ID.NO_VIDEO_AFTER_FRL) || hitIds.includes(RULE_ID.TMDS_FALLBACK)) &&
      sinkSpec.id === HDMI_ID.V2_1 &&
      req8.tmdsGbps > LIM20.gbps
    ) {
      verdictHeadline = `Requested ${req8.mode} (${req8.pixelClockMhz} MHz, ${req8.tmdsGbps} Gbps) requires HDMI 2.1 (>18 Gbps). Sink supports ${sinkSpec.label}, but link failed at FRL training.`;
      actionAdvice =
        'Cable or adapter is likely capped at HDMI 2.0 (18 Gbps) or losing high-frequency margin. Replace with a certified Ultra High Speed HDMI 2.1 (48 Gbps) cable.';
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

  const matrix = [
    {
      id: 'hdmi-21-cable',
      path: 'Certified HDMI 2.1 Cable (48 Gbps)',
      status: sinkSpec.id === HDMI_ID.V2_1 ? 'ok' : sinkSpec.id === 'unknown' ? 'warn' : 'fail',
      badge:
        sinkSpec.id === HDMI_ID.V2_1
          ? 'Recommended Fix'
          : sinkSpec.id === 'unknown'
            ? 'Verify Sink Port'
            : 'Port Capped (No Gain)',
      impact:
        sinkSpec.id === HDMI_ID.V2_1
          ? `Sustains ${req8?.mode ?? '4K120'}${hdrActive ? ' + HDR10' : ''}${vrrActive ? ` + VRR (${edid.vrr.minHz}–${edid.vrr.maxHz} Hz)` : ''}${dscSupported ? ' + DSC 1.2a' : ''} with zero feature loss.`
          : `Sink EDID caps at ${sinkSpec.label}; a 48 Gbps cable will not unlock higher FRL modes on this port.`,
    },
    {
      id: 'hdmi-20-downgrade',
      path: `Step Down to HDMI 2.0 (${LIM20.gbps} Gbps / ${LIM20.clockMhz} MHz)`,
      status: sinkSpec.id === HDMI_ID.V1_4 ? 'fail' : 'warn',
      badge: sinkSpec.id === HDMI_ID.V1_4 ? 'Exceeds Sink Port' : 'Stable w/ Trade-offs',
      impact:
        `Fixes FRL flicker/noise at 4K@60Hz 8bpc RGB (17.82 Gbps). Side-effects: caps refresh at 60Hz (no 4K120)` +
        `${hdrActive ? '; 10bpc HDR (22.28 Gbps) overflows 18G unless YCbCr 4:2:0 is used' : ''}.`,
    },
    {
      id: 'hdmi-14-downgrade',
      path: `Step Down to HDMI 1.4 (${LIM14.gbps} Gbps / ${LIM14.clockMhz} MHz)`,
      status: 'warn',
      badge: 'Safe Fallback',
      impact:
        'Eliminates high-frequency cable loss (1080p@120Hz or 4K@30Hz = 8.91 Gbps). Side-effects: disables 4K60+, HDMI Forum VRR, and 10bpc HDR.',
    },
    {
      id: 'direct-dp',
      path: 'Direct DisplayPort 1.4 (HBR3 25.92 Gbps + DSC)',
      status: 'ok',
      badge: 'Clean Bypass',
      impact:
        'If both PC and display have native DP ports, DP 1.4 + Adaptive-Sync passes high refresh + HDR + VRR cleanly without HDMI FRL cable sensitivity.',
    },
    {
      id: 'dp-hdmi-adapter',
      path: 'Active DP ↔ HDMI / USB-C PCON Adapter',
      status: 'warn',
      badge: topology?.hasAdapterOrRepeater ? 'Active in Chain (Check)' : 'Side-Effect Warning',
      impact:
        'Protocol bridge ICs frequently cap bandwidth at HDMI 2.0 (18 Gbps), strip HDMI Forum VRR / CEC, and passive/unpowered HDMI-to-DP converters can add clock jitter.',
    },
  ];

  return {
    requested: req8,
    requested10bpc: req10,
    sinkSpec,
    deepColorOffSuspect,
    verdictHeadline,
    actionAdvice,
    matrix,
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
} = {}) {
  const hasResume = events.some((e) => e.type === 'RESUME');
  const hasHdcp = events.some((e) => e.type === 'HDCP_AUTH');
  const hasModeReq = events.some((e) => e.type === 'MODE_REQUEST');

  let trigger = 'Cold boot / Hot-plug attach';
  if (hasResume) trigger = 'Sleep / Standby resume (SRC RESUME)';
  else if (hasHdcp) trigger = 'Protected content / HDCP handshake start';
  else if (hasModeReq)
    trigger = `Display mode / refresh switch (${analysis.requestedMode ?? 'requested timing'})`;

  let failOffsetSec = null;
  if (events.length >= 2) {
    const firstMs = events[0].timeMs;
    const failEvt = events.find(
      (e) => e.attrs?.result && String(e.attrs.result).toUpperCase() !== 'OK',
    );
    if (failEvt && failEvt.timeMs >= firstMs) {
      failOffsetSec = Number(((failEvt.timeMs - firstMs) / 1000).toFixed(2));
    }
  }

  const sinkModel = edid?.modelName || topology?.sink?.name || 'Unspecified Sink';
  const primary = analysis.hits?.[0];
  const failCodes = [
    ...new Set(
      events
        .map(
          (e) =>
            e.attrs?.reason ||
            e.attrs?.code ||
            (String(e.attrs?.result ?? '').toUpperCase() !== 'OK' ? e.attrs?.result : null),
        )
        .filter(Boolean),
    ),
  ].slice(0, 4);

  const frequency = header.frequency || 'Auto (not specified — repeat 5x if intermittent)';

  return {
    trigger,
    frequency,
    failOffsetSec,
    lines: [
      `1. Target Chain: ${topology?.source?.name ?? 'Source'} → ${topology?.connectionPath ?? 'Direct'} → ${sinkModel}${header.port ? ` (${header.port})` : ''}${header.sink_fw ? ` · FW ${header.sink_fw}` : ''}`,
      `2. Mode & Feature Load: ${bandwidth?.requested?.mode ?? analysis.requestedMode ?? 'Default'} (${bandwidth?.requested?.pixelClockMhz ?? '?'} MHz / ${bandwidth?.requested?.tmdsGbps ?? '?'} Gbps) · HDR10:${bandwidth?.features?.hdr10 ? 'Yes' : 'No'} · VRR:${bandwidth?.features?.vrr ? `${bandwidth.features.vrr.minHz}-${bandwidth.features.vrr.maxHz}Hz` : 'No'} · DSC:${bandwidth?.features?.dsc1p2 ? 'Yes' : 'No'}`,
      `3. Trigger & Timing: ${trigger} · Frequency: ${frequency}${failOffsetSec !== null ? ` · Fails ${failOffsetSec}s after sequence start` : ''}`,
      `4. Expected Failure Signature: ${primary ? `${primary.id} ${primary.title}` : analysis.verdict}${failCodes.length ? ` (${failCodes.join(', ')})` : ''}`,
      `5. A/B Isolation Step: ${bandwidth?.actionAdvice ?? primary?.repro?.[0] ?? 'Compare certified HDMI 2.1 cable vs 4K60 8bpc fallback.'}`,
    ],
  };
}
