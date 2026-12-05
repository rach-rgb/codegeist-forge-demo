import { hpdToggles } from './rules';

/**
 * HDMI Signal, Pin Logic-Level, Topology & Cable Analyzer.
 * Pure functions only (no @forge/api or I/O).
 */

export const STORED_LOG_CHAR_LIMIT = 12000;

export const FREQUENCY_OPTIONS = [
  { value: 'auto', label: 'Auto / Unknown (no manual input needed)' },
  { value: 'Every time (100% reproducible)', label: 'Every time (100% reproducible)' },
  { value: 'Intermittent (1 in 5–10 attempts)', label: 'Intermittent (1 in 5–10 attempts)' },
  { value: 'Only after Sleep / Standby resume', label: 'Only after Sleep / Standby resume' },
  { value: 'Only after thermal warm-up (>15 min)', label: 'Only after thermal warm-up (>15 min)' },
];

export const CABLE_OPTIONS = [
  { value: 'auto', label: 'Auto-detect / Unknown (no manual input needed)' },
  { value: 'HDMI 2.1 Ultra High Speed (Certified)', label: 'Certified Ultra High Speed HDMI 2.1' },
  {
    value: 'Standard / Bundled HDMI (Uncertified)',
    label: 'Standard / Bundled HDMI (Uncertified)',
  },
  { value: 'Long Copper HDMI (>= 3m)', label: 'Long Copper HDMI Cable (≥ 3m)' },
  { value: 'Active Optical / Retimer HDMI (AOC)', label: 'Active Optical / Retimer HDMI Cable' },
];

export const ADAPTER_OPTIONS = [
  { value: 'auto', label: 'Auto-detect from log / EDID topology' },
  { value: 'Direct HDMI-to-HDMI (No adapter)', label: 'Direct HDMI-to-HDMI (No adapter)' },
  {
    value: 'USB-C / DP-to-HDMI Active Adapter (PCON)',
    label: 'USB-C or DP-to-HDMI Adapter (Dongle/Dock)',
  },
  { value: 'HDMI-to-DP Active Converter', label: 'HDMI-to-DP Converter' },
  { value: 'AVR / Soundbar / HDMI Splitter Repeater', label: 'AVR / Soundbar / HDMI Splitter' },
  {
    value: 'CEC-Blocking Adapter (Pin 13 Open)',
    label: 'CEC-Blocking Gender / Adapter (Pin 13 Open)',
  },
];

export const LOCAL_EDID_SNIPPETS = {
  windowsPowerShell:
    "Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\DISPLAY\\*\\*\\Device Parameters' -Name EDID -ErrorAction SilentlyContinue | ForEach-Object { ($_.EDID | ForEach-Object { $_.ToString('x2') }) -join '' }",
  linuxShell:
    'for f in /sys/class/drm/card*-HDMI-*/edid; do [ -s "$f" ] && xxd -p -c 256 "$f"; done',
};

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
  if (edid?.basicAudio && edid?.cecPhysicalAddress && edid.cecPhysicalAddress !== '1.0.0.0') {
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
  if (pconAttr) {
    const label = upper(pconAttr).includes('HDMI_TO_DP')
      ? `HDMI-to-DP Converter (${pconAttr})`
      : upper(pconAttr).includes('DP') ||
          upper(pconAttr).includes('USBC') ||
          upper(pconAttr).includes('USB-C')
        ? `USB-C / DP-to-HDMI PCON (${pconAttr})`
        : String(pconAttr);
    pathChain.push({ kind: 'adapter', label });
  }
  if (
    repeaterEvent ||
    cecViaRepeater ||
    String(header.cable ?? '')
      .toLowerCase()
      .includes('splitter')
  ) {
    const addr = edid?.cecPhysicalAddress ? `CEC ${edid.cecPhysicalAddress}` : 'HDCP Repeater';
    pathChain.push({ kind: 'repeater', label: `AVR / Splitter Repeater (${addr})` });
  }
  if (cecVal === 'BLOCKED' || cecVal === 'OPEN' || cecVal === 'PIN13_OPEN') {
    pathChain.push({ kind: 'cec-blocker', label: 'CEC-Blocking Gender / Pin 13 Open' });
  }

  const connectionPath =
    pathChain.length > 0 ? pathChain.map((p) => p.label).join(' → ') : 'Direct HDMI-to-HDMI';

  const cableIdAttr =
    header.cable_id || events.find((e) => e.attrs?.cable_id)?.attrs.cable_id || null;
  const declaredCable = header.cable ?? null;
  const hitIds = (analysis.hits ?? []).map((h) => h.id);
  const frlFailedWith12G =
    (edid?.maxFrl || events.some((e) => e.attrs?.max_frl)) &&
    (hitIds.includes('R3') || hitIds.includes('R4'));

  let cableAssessment;
  if (cableIdAttr && upper(cableIdAttr) !== 'NONE') {
    cableAssessment = {
      status: 'verified',
      badge: 'Cable ID Read',
      summary: `Active / E-Marked Cable ID: ${cableIdAttr}${declaredCable ? ` (${declaredCable})` : ''}`,
    };
  } else if (frlFailedWith12G) {
    cableAssessment = {
      status: 'suspect',
      badge: 'Suspected Bandwidth Limit',
      summary: `${declaredCable ? `Declared: ${declaredCable} · ` : ''}Passive cable (no digital Cable ID); sink advertises FRL capability, but high-rate link training failed—uncertified or degraded cable suspected.`,
    };
  } else if (hitIds.includes('R1') || hitIds.includes('R2')) {
    cableAssessment = {
      status: 'suspect',
      badge: 'Check Physical Cable / Gender',
      summary: `${declaredCable ? `Declared: ${declaredCable} · ` : ''}Passive cable (no digital Cable ID); HPD/DDC instability often stems from long (>3m) cable attenuation, loose connector, or unpowered dongle.`,
    };
  } else {
    cableAssessment = {
      status: 'ok',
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

  const pwrAttr = upper(events.find((e) => e.attrs?.pwr_5v)?.attrs.pwr_5v ?? header.pwr_5v ?? '');
  let pin5v;
  if (pwrAttr === 'LOW' || pwrAttr === 'DROOP' || pwrAttr === 'FAULT') {
    pin5v = {
      id: 'pin18-5v',
      pin: 'Pin 18 (+5V_PWR)',
      level: 'LOW / DROOP',
      voltageBand: '< 4.7V fault threshold (spec: 4.7V–5.3V)',
      status: 'fail',
      detail:
        'Source +5V power rail dropped below sink minimum threshold (common on unpowered USB-C dongles or splitters).',
    };
  } else if (hpdEvents.length > 0 || edidEvents.length > 0 || pwrAttr === 'HIGH') {
    pin5v = {
      id: 'pin18-5v',
      pin: 'Pin 18 (+5V_PWR)',
      level: 'HIGH',
      voltageBand: '4.7V–5.3V nominal spec band',
      status: 'ok',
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
      status: 'missing',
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
  let pinHpd;
  if (toggles.length >= 6) {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: `TOGGLING (${toggles.length}x)`,
      voltageBand: 'Chattering across 0.4V LOW / 2.4V HIGH thresholds',
      status: 'fail',
      detail: `Unstable HPD transitions${minPulseMs !== null ? ` (shortest interval ${minPulseMs} ms)` : ''}; check connector seating, adapter power, or sink HPD pull-up.`,
    };
  } else if (hasHpdHigh) {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: toggles.length > 1 ? `HIGH (${toggles.length} transitions)` : 'HIGH (Stable)',
      voltageBand: '2.4V–5.3V HIGH threshold band',
      status: 'ok',
      detail: 'Hot-Plug Detect asserted HIGH cleanly.',
    };
  } else if (hpdEvents.length > 0) {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: 'LOW',
      voltageBand: '0.0V–0.4V LOW threshold band',
      status: 'fail',
      detail: 'Sink held HPD LOW; display appears disconnected or in deep power-off.',
    };
  } else {
    pinHpd = {
      id: 'pin19-hpd',
      pin: 'Pin 19 (HPD)',
      level: 'NOT OBSERVED',
      voltageBand: 'Spec HIGH: 2.4V–5.3V',
      status: 'missing',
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
      status: 'fail',
      detail: `DDC 0x50 read failed (${reasons}); inspect cable capacitance, adapter DDC buffer, or sink EEPROM.`,
    };
  } else {
    pinDdc = {
      id: 'pin15-16-ddc',
      pin: 'Pin 15/16 (DDC SCL/SDA)',
      level: 'HIGH (ACK OK)',
      voltageBand: '3.3V–5.0V I2C pull-up nominal',
      status: 'ok',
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
      status: 'ok',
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
      status: 'ok',
      detail: 'TMDS clock detected and active video locked.',
    };
  } else {
    pinLanes = {
      id: 'pin1-12-lanes',
      pin: 'Pin 1–12 (CLK / FRL Lanes)',
      level: clkDetAttr === 'LOW' ? 'CLK_DET LOW' : 'NOT LOCKED',
      voltageBand: 'SCDC 0x40 status',
      status: 'missing',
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
      status: 'degraded',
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
      status: 'ok',
      detail:
        'No CEC response (CEC disabled in sink menu or CEC-blocking gender fitted on Pin 13).',
    };
  } else if (cecRaw === 'IDLE' || cecRaw === 'OK' || edid?.cecPhysicalAddress) {
    pinCec = {
      id: 'pin13-cec',
      pin: 'Pin 13 (CEC Bus)',
      level: 'HIGH (IDLE)',
      voltageBand: '2.5V–3.6V nominal idle band',
      status: 'ok',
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
      status: 'skipped',
      detail: 'CEC bus was not polled in this capture (normal for PC monitors without CEC).',
    };
  }

  return [pin5v, pinHpd, pinDdc, pinLanes, pinCec];
}

/**
 * Applies optional user-selected cable/adapter/frequency dropdown values into the `#` header of `rawText`
 * in-place (preserving exact line count whenever a `#` header already exists so line citations never shift).
 */
export function applyHardwareContextOverrides(
  rawText = '',
  { cable = 'auto', adapter = 'auto', frequency = 'auto' } = {},
) {
  const useCable = cable && cable !== 'auto';
  const useAdapter = adapter && adapter !== 'auto';
  const useFreq = frequency && frequency !== 'auto';
  if (!useCable && !useAdapter && !useFreq) return rawText;

  const lines = String(rawText ?? '').split(/\r?\n/);
  const headerIndexes = [];
  lines.forEach((line, idx) => {
    if (line.trim().startsWith('#')) headerIndexes.push(idx);
  });

  const cleanQuote = (v) => String(v).replace(/"/g, "'");

  if (headerIndexes.length === 0) {
    const parts = ['#'];
    if (useCable) parts.push(`cable="${cleanQuote(cable)}"`);
    if (useAdapter) parts.push(`adapter="${cleanQuote(adapter)}"`);
    if (useFreq) parts.push(`frequency="${cleanQuote(frequency)}"`);
    return `${parts.join(' ')}\n${rawText}`;
  }

  if (useCable) {
    const cableIdx = headerIndexes.find((i) => /\bcable=/i.test(lines[i]));
    if (cableIdx !== undefined) {
      lines[cableIdx] = lines[cableIdx].replace(
        /\bcable=("[^"]*"|\S+)/i,
        `cable="${cleanQuote(cable)}"`,
      );
    } else {
      lines[headerIndexes[headerIndexes.length - 1]] += ` cable="${cleanQuote(cable)}"`;
    }
  }

  if (useAdapter) {
    const adapterIdx = headerIndexes.find((i) => /\b(?:adapter|pcon)=/i.test(lines[i]));
    if (adapterIdx !== undefined) {
      lines[adapterIdx] = lines[adapterIdx].replace(
        /\b(?:adapter|pcon)=("[^"]*"|\S+)/i,
        `adapter="${cleanQuote(adapter)}"`,
      );
    } else {
      lines[headerIndexes[headerIndexes.length - 1]] += ` adapter="${cleanQuote(adapter)}"`;
    }
  }

  if (useFreq) {
    const freqIdx = headerIndexes.find((i) => /\bfrequency=/i.test(lines[i]));
    if (freqIdx !== undefined) {
      lines[freqIdx] = lines[freqIdx].replace(
        /\bfrequency=("[^"]*"|\S+)/i,
        `frequency="${cleanQuote(frequency)}"`,
      );
    } else {
      lines[headerIndexes[headerIndexes.length - 1]] += ` frequency="${cleanQuote(frequency)}"`;
    }
  }

  return lines.join('\n');
}
