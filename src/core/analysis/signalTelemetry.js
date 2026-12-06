import { ADAPTER_KINDS, CHAIN_KIND } from '../constant/adapters';
import { DEFAULT_CEC_ADDRESS } from '../constant/hdmi';
import { AUTO, CABLE_STATUS, CUSTOMER_MAX_CHARS } from '../constant/hardware';
import { RULE_ID } from '../constant/rules';
import { STAGE_STATUS } from '../constant/stages';
import { findHpdStorm, hpdToggles } from './rules';

/**
 * HDMI Signal, Pin Logic-Level, Topology & Cable Analyzer.
 * Pure functions only (no @forge/api or I/O).
 */

/** pwr_5v values that mean the +5V rail dropped */
const PWR_5V_FAULTS = ['LOW', 'DROOP', 'FAULT'];

const upper = (v) => String(v ?? '').toUpperCase();

function inferDeviceKind(name = '', role = 'sink', edid = null) {
  const s = String(name).toLowerCase();
  if (role === 'source') {
    if (s.includes('laptop') || s.includes('book')) return 'Laptop';
    if (s.includes('console') || s.includes('stb') || s.includes('box')) return 'Console / Set-Top';
    if (s.includes('minipc') || s.includes('mini-pc')) return 'Mini PC';
    if (s.includes('desktop') || s.includes('workstation')) return 'Desktop PC';
    return 'HDMI Source';
  }
  if (s.includes('tv') || s.includes('oled')) return 'TV';
  if (s.includes('proj') || s.includes('beam')) return 'Projector';
  if (s.includes('avr') || s.includes('soundbar') || s.includes('bar')) return 'AVR / Soundbar';
  if (s.includes('capture') || s.includes('cap')) return 'Capture Device';
  if (s.includes('monitor') || s.includes('display') || s.includes('panel')) return 'Monitor';
  if (
    edid?.basicAudio &&
    edid?.cecPhysicalAddress &&
    edid.cecPhysicalAddress !== DEFAULT_CEC_ADDRESS
  ) {
    return 'TV / Audio Sink (via Repeater)';
  }
  return edid?.basicAudio ? 'HDMI Display / TV' : 'HDMI Sink';
}

function isRepeaterCecAddress(cecAddr) {
  if (!cecAddr) return false;
  const parts = String(cecAddr).split('.').map(Number);
  return parts.length === 4 && parts[0] > 0 && (parts[1] > 0 || parts[2] > 0 || parts[3] > 0);
}

/**
 * 어댑터 판정은 이 두 함수에서만 합니다.
 * 헤더 `adapter=` 에는 ADAPTER_KINDS 의 id 를 적습니다. 이전 형식으로 저장된 로그는 라벨 문자열을
 * 적었으므로, 라벨도 같은 종류로 읽습니다.
 */
export const adapterKindOf = (value) =>
  ADAPTER_KINDS.find((kind) => kind.id === value || kind.label === value) ?? null;

/** 로그의 `pcon=` 힌트 문자열(예: USB-C_DP_TO_HDMI)을 PCON / HDMI→DP 변환기로 구분하고 라벨을 만듭니다. */
function adapterStepFromHint(hint) {
  const normalized = upper(hint).replace(/[-\s]/g, '_');
  if (normalized.includes('HDMI_TO_DP')) {
    return { kind: CHAIN_KIND.ADAPTER, label: `HDMI-to-DP Converter (${hint})` };
  }
  const isPcon =
    normalized.includes('DP') || normalized.includes('USBC') || normalized.includes('USB_C');
  return {
    kind: CHAIN_KIND.ADAPTER,
    label: isPcon ? `USB-C / DP-to-HDMI PCON (${hint})` : String(hint),
  };
}

/**
 * Automatically identifies Source, Intermediate Adapter/Repeater/CEC gender, Sink,
 * and Cable certification / bandwidth status without requiring user text entry.
 */
export function deriveTopologyAndCable(header = {}, events = [], edid = null, analysis = {}) {
  const sourceName = header.source ?? 'Unspecified Source';
  const sourceKind = inferDeviceKind(sourceName, 'source');
  const sourceDetail = [header.gpu, header.source_fw ? `fw ${header.source_fw}` : null]
    .filter(Boolean)
    .join(', ');

  const sinkName =
    header.sink ?? (edid ? `${edid.manufacturer} ${edid.productCode}` : 'Unspecified Sink');
  const sinkKind = inferDeviceKind(sinkName, 'sink', edid);
  const sinkDetail = [
    header.port,
    header.sink_fw ? `fw ${header.sink_fw}` : null,
    edid?.manufacturer ? `EDID ${edid.manufacturer}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const pconAttr =
    header.pcon || header.adapter || events.find((e) => e.attrs?.pcon)?.attrs.pcon || null;
  const repeaterEvent = events.find(
    (e) => upper(e.attrs?.repeater) === 'YES' || upper(e.attrs?.repeater) === 'TRUE',
  );
  const cecViaRepeater = isRepeaterCecAddress(edid?.cecPhysicalAddress);
  const cecEvent = events.find((e) => e.attrs?.cec || e.attrs?.cec_state);
  const cecVal = upper(cecEvent?.attrs?.cec ?? cecEvent?.attrs?.cec_state ?? header.cec);

  const pathChain = [];
  const chosen = adapterKindOf(header.adapter);
  if (chosen) {
    // The user picked the connection explicitly, so it replaces what the log suggests.
    if (chosen.chain) pathChain.push({ kind: chosen.chain, label: chosen.label });
  } else {
    if (pconAttr) pathChain.push(adapterStepFromHint(pconAttr));
    if (
      repeaterEvent ||
      cecViaRepeater ||
      String(header.cable ?? '')
        .toLowerCase()
        .includes('splitter')
    ) {
      const addr = edid?.cecPhysicalAddress ? `CEC ${edid.cecPhysicalAddress}` : 'HDCP Repeater';
      pathChain.push({ kind: CHAIN_KIND.REPEATER, label: `AVR / Splitter Repeater (${addr})` });
    }
    if (cecVal === 'BLOCKED' || cecVal === 'OPEN' || cecVal === 'PIN13_OPEN') {
      pathChain.push({ kind: CHAIN_KIND.CEC_BLOCKER, label: 'CEC-Blocking Gender / Pin 13 Open' });
    }
  }

  const connectionPath =
    pathChain.length > 0 ? pathChain.map((p) => p.label).join(' → ') : 'Direct HDMI-to-HDMI';

  const cableIdAttr =
    header.cable_id || events.find((e) => e.attrs?.cable_id)?.attrs.cable_id || null;
  const declaredCable = header.cable ?? null;
  const hitIds = (analysis.hits ?? []).map((h) => h.id);
  const frlFailedWith12G =
    (edid?.maxFrl || events.some((e) => e.attrs?.max_frl)) &&
    (hitIds.includes(RULE_ID.NO_VIDEO_AFTER_FRL) || hitIds.includes(RULE_ID.TMDS_FALLBACK));

  let cableAssessment;
  if (cableIdAttr && upper(cableIdAttr) !== 'NONE') {
    cableAssessment = {
      status: CABLE_STATUS.VERIFIED,
      badge: 'Cable ID Read',
      summary: `Active / E-Marked Cable ID: ${cableIdAttr}${declaredCable ? ` (${declaredCable})` : ''}`,
    };
  } else if (frlFailedWith12G) {
    cableAssessment = {
      status: CABLE_STATUS.SUSPECT,
      badge: 'Suspected Bandwidth Limit',
      summary: `${declaredCable ? `Declared: ${declaredCable} · ` : ''}Passive cable (no digital Cable ID); sink advertises FRL capability, but high-rate link training failed—uncertified or degraded cable suspected.`,
    };
  } else if (hitIds.includes(RULE_ID.HPD_STORM) || hitIds.includes(RULE_ID.EDID_FAIL)) {
    cableAssessment = {
      status: CABLE_STATUS.SUSPECT,
      badge: 'Check Physical Cable / Gender',
      summary: `${declaredCable ? `Declared: ${declaredCable} · ` : ''}Passive cable (no digital Cable ID); HPD/DDC instability often stems from long (>3m) cable attenuation, loose connector, or unpowered dongle.`,
    };
  } else {
    cableAssessment = {
      status: CABLE_STATUS.OK,
      badge: declaredCable ? 'Declared' : 'Passive (No Fault)',
      summary: declaredCable
        ? `${declaredCable} (passive copper cables do not report electronic serials; link is stable)`
        : 'Passive HDMI cable (no electronic Cable ID; link behavior normal)',
    };
  }

  return {
    source: { name: sourceName, kind: sourceKind, detail: sourceDetail },
    connectionPath,
    hasAdapterOrRepeater: pathChain.length > 0,
    sink: {
      name: sinkName,
      kind: sinkKind,
      detail: sinkDetail,
      cecPhysicalAddress: edid?.cecPhysicalAddress ?? null,
    },
    cable: cableAssessment,
  };
}

/**
 * Evaluates the 5 physical/register HDMI channels using digital HIGH/LOW states and
 * official HDMI specification threshold voltage bands (no fabricated analog decimals).
 */
export function derivePinAndSignalCheck(header = {}, events = [], edid = null) {
  const hpdEvents = events.filter((e) => e.type === 'HPD');
  const edidEvents = events.filter((e) => e.type === 'EDID_READ');
  const frlEvents = events.filter((e) => e.type === 'FRL_TRAIN');
  const videoOn = events.some((e) => e.type === 'VIDEO' && upper(e.attrs?.state) === 'ON');

  // A single drop anywhere in the capture counts, even if the rail was HIGH earlier.
  const pwrValues = [
    ...events.filter((e) => e.attrs?.pwr_5v).map((e) => upper(e.attrs.pwr_5v)),
    ...(header.pwr_5v ? [upper(header.pwr_5v)] : []),
  ];
  const pwrAttr = pwrValues.find((v) => PWR_5V_FAULTS.includes(v)) ?? pwrValues[0] ?? '';
  let pin5v;
  if (PWR_5V_FAULTS.includes(pwrAttr)) {
    pin5v = {
      id: 'pin18-5v',
      pin: 'Pin 18 (+5V_PWR)',
      level: 'LOW / DROOP',
      voltageBand: '< 4.7V fault threshold (spec: 4.7V–5.3V)',
      status: STAGE_STATUS.FAIL,
      detail:
        'Source +5V power rail dropped below sink minimum threshold (common on unpowered USB-C dongles or splitters).',
    };
  } else if (hpdEvents.length > 0 || edidEvents.length > 0 || pwrAttr === 'HIGH') {
    pin5v = {
      id: 'pin18-5v',
      pin: 'Pin 18 (+5V_PWR)',
      level: 'HIGH',
      voltageBand: '4.7V–5.3V nominal spec band',
      status: STAGE_STATUS.OK,
      detail:
        pwrAttr === 'HIGH'
          ? '5V power-good asserted in telemetry.'
          : 'Inferred HIGH from active sink HPD/DDC response.',
    };
  } else {
    pin5v = {
      id: 'pin18-5v',
      pin: 'Pin 18 (+5V_PWR)',
      level: 'NOT OBSERVED',
      voltageBand: 'Spec: 4.7V–5.3V',
      status: STAGE_STATUS.MISSING,
      detail: 'No +5V or downstream handshake events recorded.',
    };
  }

  const toggles = hpdToggles(events);
  let minPulseMs = null;
  for (let i = 1; i < toggles.length; i += 1) {
    const dt = toggles[i].timeMs - toggles[i - 1].timeMs;
    if (dt >= 0 && (minPulseMs === null || dt < minPulseMs)) minPulseMs = dt;
  }
  const hasHpdHigh = hpdEvents.some((e) => upper(e.attrs?.state) === 'HIGH');
  // Same threshold and time window as rule R1, so this pin fails exactly when R1 matches.
  const storm = findHpdStorm(events);
  let pinHpd;
  if (storm) {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: `TOGGLING (${storm.length}x)`,
      voltageBand: 'Chattering across 0.4V LOW / 2.4V HIGH thresholds',
      status: STAGE_STATUS.FAIL,
      detail: `Unstable HPD transitions${minPulseMs !== null ? ` (shortest interval ${minPulseMs} ms)` : ''}; check connector seating, adapter power, or sink HPD pull-up.`,
    };
  } else if (hasHpdHigh) {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: toggles.length > 1 ? `HIGH (${toggles.length} transitions)` : 'HIGH (Stable)',
      voltageBand: '2.4V–5.3V HIGH threshold band',
      status: STAGE_STATUS.OK,
      detail: 'Hot-Plug Detect asserted HIGH cleanly.',
    };
  } else if (hpdEvents.length > 0) {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: 'LOW',
      voltageBand: '0.0V–0.4V LOW threshold band',
      status: STAGE_STATUS.FAIL,
      detail: 'Sink held HPD LOW; display appears disconnected or in deep power-off.',
    };
  } else {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: 'NOT OBSERVED',
      voltageBand: 'Spec HIGH: 2.4V–5.3V',
      status: STAGE_STATUS.MISSING,
      detail: 'No HPD line transitions captured.',
    };
  }

  const edidOk = edidEvents.some((e) => upper(e.attrs?.result) === 'OK');
  const edidFails = edidEvents.filter((e) => e.attrs?.result && upper(e.attrs.result) !== 'OK');
  let pinDdc;
  if (edidEvents.length === 0) {
    pinDdc = {
      id: 'pin15-16-ddc',
      pin: 'Pin 15/16 (DDC SCL/SDA)',
      level: hasHpdHigh ? 'IDLE / NO POLL' : 'NOT OBSERVED',
      voltageBand: '3.3V–5.0V I2C pull-up band',
      status: hasHpdHigh ? 'degraded' : 'missing',
      detail: hasHpdHigh
        ? 'HPD went HIGH, but no I2C 0x50 EDID transaction occurred.'
        : 'DDC bus not yet active.',
    };
  } else if (!edidOk || edid?.checksumOk === false) {
    const reasons =
      [...new Set(edidFails.map((e) => upper(e.attrs.result)))].join(', ') || 'CHECKSUM_FAIL';
    pinDdc = {
      id: 'pin15-16-ddc',
      pin: 'Pin 15/16 (DDC SCL/SDA)',
      level: 'LOW GLITCH / ERR',
      voltageBand: '3.3V–5.0V I2C bus (capacitance / pull-up margin)',
      status: STAGE_STATUS.FAIL,
      detail: `DDC 0x50 read failed (${reasons}); inspect cable capacitance, adapter DDC buffer, or sink EEPROM.`,
    };
  } else {
    pinDdc = {
      id: 'pin15-16-ddc',
      pin: 'Pin 15/16 (DDC SCL/SDA)',
      level: 'HIGH (ACK OK)',
      voltageBand: '3.3V–5.0V I2C pull-up nominal',
      status: STAGE_STATUS.OK,
      detail: `EDID read succeeded${edid ? ` (${edid.rawBytes}B verified)` : ''}.`,
    };
  }

  const laneLockAttr =
    [...events].reverse().find((e) => e.attrs?.lane_lock)?.attrs.lane_lock ?? null;
  const clkDetAttr = upper(
    [...events].reverse().find((e) => e.attrs?.clk_det)?.attrs.clk_det ?? '',
  );
  const cedErrAttr = [...events].reverse().find((e) => e.attrs?.ced_err)?.attrs.ced_err ?? null;
  const frlOk = frlEvents.some((e) => upper(e.attrs?.result) === 'OK');
  const frlFail = frlEvents.some((e) => e.attrs?.result && upper(e.attrs?.result) !== 'OK');

  let pinLanes;
  if (frlOk) {
    pinLanes = {
      id: 'pin1-12-lanes',
      pin: 'Pin 1–12 (CLK / FRL Lanes)',
      level: laneLockAttr || 'ALL LANES HIGH (LOCKED)',
      voltageBand: 'Differential CML swing (SCDC lock HIGH)',
      status: STAGE_STATUS.OK,
      detail: `FRL link training locked${cedErrAttr ? ` · CED errors: ${cedErrAttr}` : ''}.`,
    };
  } else if (frlFail) {
    const recovered = videoOn;
    pinLanes = {
      id: 'pin1-12-lanes',
      pin: 'Pin 1–12 (CLK / FRL Lanes)',
      level: laneLockAttr
        ? `${laneLockAttr}${recovered ? ' → TMDS OK' : ''}`
        : recovered
          ? 'FRL UNLOCK → TMDS HIGH'
          : 'UNLOCK (LOW)',
      voltageBand: 'SCDC 0x40 lane lock / 0x50 CED counter',
      status: recovered ? 'degraded' : 'fail',
      detail: `${recovered ? 'FRL training unlocked and stepped down to TMDS' : 'High-speed lanes failed symbol lock'}${cedErrAttr ? ` (SCDC CED errors: ${cedErrAttr})` : ''}.`,
    };
  } else if (videoOn || clkDetAttr === 'HIGH') {
    pinLanes = {
      id: 'pin1-12-lanes',
      pin: 'Pin 1–12 (TMDS Clock & Data)',
      level: 'CLK_DET HIGH',
      voltageBand: 'Differential TMDS clock locked',
      status: STAGE_STATUS.OK,
      detail: 'TMDS clock detected and active video locked.',
    };
  } else {
    pinLanes = {
      id: 'pin1-12-lanes',
      pin: 'Pin 1–12 (CLK / FRL Lanes)',
      level: clkDetAttr === 'LOW' ? 'CLK_DET LOW' : 'NOT LOCKED',
      voltageBand: 'SCDC 0x40 status',
      status: STAGE_STATUS.MISSING,
      detail: 'High-speed link did not reach active clock/lane lock.',
    };
  }

  const cecRaw = upper(
    events.find((e) => e.attrs?.cec || e.attrs?.cec_state)?.attrs.cec ??
      events.find((e) => e.attrs?.cec_state)?.attrs.cec_state ??
      header.cec ??
      '',
  );
  let pinCec;
  if (cecRaw === 'STANDBY' || cecRaw === 'STANDBY_STORM' || cecRaw === 'LOW_STUCK') {
    pinCec = {
      id: 'pin13-cec',
      pin: 'Pin 13 (CEC Bus)',
      level: cecRaw === 'LOW_STUCK' ? 'LOW STUCK' : 'STANDBY EVENT',
      voltageBand: 'Spec: 2.5V–3.6V idle pull-up',
      status: STAGE_STATUS.DEGRADED,
      detail:
        cecRaw === 'LOW_STUCK'
          ? 'CEC bus pulled LOW continuously; faulty device on HDMI chain may block bus.'
          : 'CEC Standby command observed; another connected TV/AVR may be turning display off.',
    };
  } else if (cecRaw === 'BLOCKED' || cecRaw === 'OPEN' || cecRaw === 'NO_ACK') {
    pinCec = {
      id: 'pin13-cec',
      pin: 'Pin 13 (CEC Bus)',
      level: 'OPEN / NO ACK',
      voltageBand: 'Pin 13 isolated or CEC disabled',
      status: STAGE_STATUS.OK,
      detail:
        'No CEC response (CEC disabled in sink menu or CEC-blocking gender fitted on Pin 13).',
    };
  } else if (cecRaw === 'IDLE' || cecRaw === 'OK' || edid?.cecPhysicalAddress) {
    pinCec = {
      id: 'pin13-cec',
      pin: 'Pin 13 (CEC Bus)',
      level: 'HIGH (IDLE)',
      voltageBand: '2.5V–3.6V nominal idle band',
      status: STAGE_STATUS.OK,
      detail: edid?.cecPhysicalAddress
        ? `CEC physical address ${edid.cecPhysicalAddress} assigned; no spurious power commands.`
        : 'CEC bus idle HIGH.',
    };
  } else {
    pinCec = {
      id: 'pin13-cec',
      pin: 'Pin 13 (CEC Bus)',
      level: 'NOT POLLED',
      voltageBand: 'Spec: 2.5V–3.6V idle',
      status: STAGE_STATUS.SKIPPED,
      detail: 'CEC bus was not polled in this capture (normal for PC monitors without CEC).',
    };
  }

  return [pin5v, pinHpd, pinDdc, pinLanes, pinCec];
}

/**
 * Writes the user's cable / adapter / frequency picks into the log's `#` header.
 * Existing lines are never moved, so evidence line numbers stay the same as in the log the user
 * analyzed: values go into an existing header line, or into a new header line after the last line.
 * @param {{ cable?: string, adapter?: string, frequency?: string, customer?: string }} picks
 *   cable and frequency are header text (AUTO = no change); adapter is an ADAPTER_KINDS id and is written as that id;
 *   customer is free text (empty = no change).
 */
export function applyHardwareContextOverrides(
  rawText = '',
  { cable = AUTO, adapter = AUTO, frequency = AUTO, customer = '' } = {},
) {
  const adapterId = ADAPTER_KINDS.some((kind) => kind.id === adapter) ? adapter : null;
  const customerText = String(customer ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CUSTOMER_MAX_CHARS);
  const picks = [
    ['cable', cable && cable !== AUTO ? cable : null, /\bcable=("[^"]*"|\S+)/i],
    ['adapter', adapterId, /\b(?:adapter|pcon)=("[^"]*"|\S+)/i],
    ['frequency', frequency && frequency !== AUTO ? frequency : null, /\bfrequency=("[^"]*"|\S+)/i],
    ['customer', customerText || null, /\bcustomer=("[^"]*"|\S+)/i],
  ].filter(([, value]) => value);
  if (!picks.length) return rawText;

  const text = String(rawText ?? '');
  const lines = text.split(/\r?\n/);
  const headerIndexes = lines.flatMap((line, idx) => (line.trim().startsWith('#') ? [idx] : []));
  const quoted = (value) => `"${String(value).replace(/"/g, "'")}"`;

  if (headerIndexes.length === 0) {
    const header = `# ${picks.map(([key, value]) => `${key}=${quoted(value)}`).join(' ')}`;
    return text.endsWith('\n') ? `${text}${header}` : `${text}\n${header}`;
  }

  for (const [key, value, pattern] of picks) {
    const idx = headerIndexes.find((i) => pattern.test(lines[i]));
    if (idx !== undefined) lines[idx] = lines[idx].replace(pattern, `${key}=${quoted(value)}`);
    else lines[headerIndexes[headerIndexes.length - 1]] += ` ${key}=${quoted(value)}`;
  }
  return lines.join('\n');
}
