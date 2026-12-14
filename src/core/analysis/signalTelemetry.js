import { ADAPTER_KINDS, CHAIN_KIND } from '../constant/adapters';
import { DEFAULT_CEC_ADDRESS } from '../constant/hdmi';
import {
  AUTO,
  CABLE_STATUS,
  CUSTOMER_MAX_CHARS,
  isCertifiedCable,
  SYMPTOM_MAX_CHARS,
} from '../constant/hardware';
import { RULE_ID } from '../constant/rules';
import { SIGNAL_BASIS, SIGNAL_ID, STAGE_STATUS } from '../constant/stages';
import { findHpdStorm, hpdToggles } from './rules';

/**
 * HDMI signal-state checks (from values the log reports), topology and cable analyzer.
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
  (value &&
    ADAPTER_KINDS.find((kind) => [kind.id, kind.label, kind.formerLabel].includes(value))) ||
  null;

/** 로그의 `pcon=` 힌트 문자열(예: USB-C_DP_TO_HDMI)을 PCON / HDMI→DP 변환기로 구분하고 라벨을 만듭니다. */
function adapterStepFromHint(hint) {
  const normalized = upper(hint).replace(/[-\s]/g, '_');
  if (normalized.includes('HDMI_TO_DP')) {
    return { kind: CHAIN_KIND.ADAPTER, label: 'HDMI-to-DP Converter' };
  }
  const isPcon =
    normalized.includes('DP') || normalized.includes('USBC') || normalized.includes('USB_C');
  return {
    kind: CHAIN_KIND.ADAPTER,
    label: isPcon ? 'USB-C / DP-to-HDMI PCON' : String(hint),
  };
}

/** What the header says about the cable (grade and length), or null. */
const declaredCableOf = (header = {}) =>
  [header.cable, header.cable_length].filter(Boolean).join(', ') || null;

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
  const declaredCable = declaredCableOf(header);
  const hitIds = (analysis.hits ?? []).map((h) => h.id);
  const frlFailedWith12G =
    (edid?.maxFrl || events.some((e) => e.attrs?.max_frl)) &&
    (hitIds.includes(RULE_ID.NO_VIDEO_AFTER_FRL) || hitIds.includes(RULE_ID.TMDS_FALLBACK));

  let cableAssessment;
  if (cableIdAttr && upper(cableIdAttr) !== 'NONE') {
    cableAssessment = {
      status: CABLE_STATUS.VERIFIED,
      badge: 'Cable ID Read',
      // Shown on screen: only a cable that identified itself tells the user something new.
      shown: `The cable identified itself in the log: ${cableIdAttr}`,
      summary: `Active / E-Marked Cable ID: ${cableIdAttr}${declaredCable ? ` (${declaredCable})` : ''}`,
    };
  } else if (frlFailedWith12G) {
    cableAssessment = {
      status: CABLE_STATUS.SUSPECT,
      badge: 'Suspected Bandwidth Limit',
      summary: `${declaredCable ? `Declared: ${declaredCable} · ` : ''}No Cable ID in the log; sink advertises FRL capability, but high-rate link training failed—${isCertifiedCable(header) ? 'check the cable, port or adapter' : 'uncertified or degraded cable suspected'}.`,
    };
  } else if (hitIds.includes(RULE_ID.HPD_STORM) || hitIds.includes(RULE_ID.EDID_FAIL)) {
    cableAssessment = {
      status: CABLE_STATUS.SUSPECT,
      badge: 'Check Physical Cable / Gender',
      summary: `${declaredCable ? `Declared: ${declaredCable} · ` : ''}No Cable ID in the log; an unstable connection often points to a loose connector, a worn cable, or an unpowered dongle.`,
    };
  } else {
    cableAssessment = {
      status: CABLE_STATUS.OK,
      badge: declaredCable ? 'Declared' : 'No Fault',
      summary: declaredCable
        ? `${declaredCable} (no Cable ID in the log; link is stable)`
        : 'No Cable ID in the log; link behavior is normal',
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

/** lane_lock 값의 레인별 상태. 예전 표기(HIGH/LOW)도 같은 뜻으로 읽습니다 (저장된 로그 호환). */
const LANE_LOCKED = ['LOCK', 'LOCKED', 'HIGH', '1'];
const LANE_UNLOCKED = ['UNLOCK', 'UNLOCKED', 'LOW', '0'];

/** "L0:LOCK,L1:UNLOCK" → { locked: ['L0'], unlocked: ['L1'] } */
export function parseLaneLock(value) {
  const lanes = String(value ?? '')
    .split(',')
    .map((part) => part.trim().split(':'))
    .filter(([lane, state]) => lane && state);
  return {
    locked: lanes.filter(([, s]) => LANE_LOCKED.includes(upper(s))).map(([l]) => l),
    unlocked: lanes.filter(([, s]) => LANE_UNLOCKED.includes(upper(s))).map(([l]) => l),
  };
}

const laneLockText = (value) => {
  const { locked, unlocked } = parseLaneLock(value);
  if (!locked.length && !unlocked.length) return null;
  return unlocked.length
    ? `${locked.length} of ${locked.length + unlocked.length} lanes locked (${unlocked.join(', ')} not locked)`
    : `All ${locked.length} lanes locked`;
};

const lastAttr = (events, key) => [...events].reverse().find((e) => e.attrs?.[key])?.attrs[key];

/** Table wording of one line; the expert pair falls back to the plain one. */
const shownAs = (plainState, plainNote = '', state = plainState, note = plainNote) => ({
  plain: { state: plainState, note: plainNote },
  expert: { state, note },
});

const counted = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * Signal-state checks for the five HDMI line groups, from values the log reports.
 * Nothing here is an electrical measurement: each item says whether its state was reported in the
 * log (observed), deduced from other events (inferred), or absent (not observed).
 * shown is the table wording on screen: plain { state, note } and expert { state, note }.
 */
export function derivePinAndSignalCheck(header = {}, events = [], edid = null) {
  const hpdEvents = events.filter((e) => e.type === 'HPD');
  const edidEvents = events.filter((e) => e.type === 'EDID_READ');
  const frlEvents = events.filter((e) => e.type === 'FRL_TRAIN');
  const videoOn = events.some((e) => e.type === 'VIDEO' && upper(e.attrs?.state) === 'ON');
  const hasHpdHigh = hpdEvents.some((e) => upper(e.attrs?.state) === 'HIGH');
  const notObserved = (id, pin, detail, status = STAGE_STATUS.MISSING) => ({
    id,
    pin,
    level: 'No data',
    status,
    basis: SIGNAL_BASIS.NOT_OBSERVED,
    detail,
    shown: shownAs('Not checked', 'Not in this log'),
  });

  // A single drop anywhere in the capture counts, even if the rail was reported present earlier.
  const pwrValues = [
    ...events.filter((e) => e.attrs?.pwr_5v).map((e) => upper(e.attrs.pwr_5v)),
    ...(header.pwr_5v ? [upper(header.pwr_5v)] : []),
  ];
  const pwrAttr = pwrValues.find((v) => PWR_5V_FAULTS.includes(v)) ?? pwrValues[0] ?? '';
  const pin5vName = 'Pin 18 (+5V)';
  let pin5v;
  if (PWR_5V_FAULTS.includes(pwrAttr)) {
    pin5v = {
      id: SIGNAL_ID.POWER,
      pin: pin5vName,
      level: 'Dropped',
      status: STAGE_STATUS.FAIL,
      basis: SIGNAL_BASIS.OBSERVED,
      detail:
        'The capture reports the +5V supply dropping (common with unpowered USB-C dongles or splitters).',
      shown: shownAs(
        'Failed',
        'Power to the display dropped.',
        'Dropped',
        'Check adapter or splitter power',
      ),
    };
  } else if (pwrAttr) {
    pin5v = {
      id: SIGNAL_ID.POWER,
      pin: pin5vName,
      level: 'Present',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'The capture reports the +5V supply as present.',
      shown: shownAs('OK', '', 'Present'),
    };
  } else if (hasHpdHigh) {
    // HPD HIGH 만 근거로 씁니다. HPD LOW 뿐이거나 EDID 읽기만 있으면(디스플레이가 자기 전원으로 답할 수 있음) 추정하지 않습니다.
    pin5v = {
      id: SIGNAL_ID.POWER,
      pin: pin5vName,
      level: 'Present',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.INFERRED,
      detail:
        'The display raised hot-plug, which the HDMI spec allows only while it sees +5V from the source.',
      shown: shownAs(
        'OK',
        'From the display connecting (inferred)',
        'Present',
        'From hot-plug (inferred)',
      ),
    };
  } else {
    pin5v = notObserved(
      SIGNAL_ID.POWER,
      pin5vName,
      'Not in this log. A PC cannot measure +5V; display-side or analyzer captures report it.',
    );
  }

  const toggles = hpdToggles(events);
  let minPulseMs = null;
  for (let i = 1; i < toggles.length; i += 1) {
    const dt = toggles[i].timeMs - toggles[i - 1].timeMs;
    if (dt >= 0 && (minPulseMs === null || dt < minPulseMs)) minPulseMs = dt;
  }
  // Same threshold and time window as rule R1, so this line fails exactly when R1 matches.
  const storm = findHpdStorm(events);
  const pinHpdName = 'Pin 19 (Hot-plug detect)';
  let pinHpd;
  if (storm) {
    pinHpd = {
      id: SIGNAL_ID.HPD,
      pin: pinHpdName,
      level: `Toggling (${storm.length}x)`,
      status: STAGE_STATUS.FAIL,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: `Unstable hot-plug transitions${minPulseMs !== null ? ` (shortest interval ${minPulseMs} ms)` : ''}; check connector seating, adapter power, or the display's power state.`,
      shown: shownAs(
        'Unstable',
        'The connection kept dropping and coming back.',
        'Toggling',
        `${counted(storm.length, 'change')}${minPulseMs !== null ? ` · shortest ${minPulseMs} ms` : ''}`,
      ),
    };
  } else if (hasHpdHigh) {
    pinHpd = {
      id: SIGNAL_ID.HPD,
      pin: pinHpdName,
      level: toggles.length > 1 ? `Asserted (${toggles.length} transitions)` : 'Asserted',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'The display signaled it is connected.',
      shown: shownAs('OK', '', 'Connected', counted(toggles.length, 'transition')),
    };
  } else if (hpdEvents.length > 0) {
    pinHpd = {
      id: SIGNAL_ID.HPD,
      pin: pinHpdName,
      level: 'Not asserted',
      status: STAGE_STATUS.FAIL,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'The display did not signal a connection; it may be off or in deep standby.',
      shown: shownAs(
        'Failed',
        'The display did not signal a connection.',
        'Not connected',
        'Off or in deep standby',
      ),
    };
  } else {
    pinHpd = notObserved(SIGNAL_ID.HPD, pinHpdName, 'No hot-plug events in this log.');
  }

  const edidOk = edidEvents.some((e) => upper(e.attrs?.result) === 'OK');
  const edidFails = edidEvents.filter((e) => e.attrs?.result && upper(e.attrs.result) !== 'OK');
  const pinDdcName = 'Pin 15/16 (DDC, EDID)';
  let pinDdc;
  if (edidEvents.length === 0) {
    pinDdc = hasHpdHigh
      ? {
          id: SIGNAL_ID.DDC,
          pin: pinDdcName,
          level: 'No EDID read',
          status: STAGE_STATUS.DEGRADED,
          basis: SIGNAL_BASIS.OBSERVED,
          detail: 'Hot-plug was asserted, but the log has no EDID read after it.',
          shown: shownAs(
            'Failed',
            'The display information was never read.',
            'No read',
            'No EDID read after hot-plug',
          ),
        }
      : notObserved(SIGNAL_ID.DDC, pinDdcName, 'No EDID reads in this log.');
  } else if (!edidOk || edid?.checksumOk === false) {
    const reasons =
      [...new Set(edidFails.map((e) => upper(e.attrs.result)))].join(', ') || 'CHECKSUM_FAIL';
    pinDdc = {
      id: SIGNAL_ID.DDC,
      pin: pinDdcName,
      level: `EDID read failed (${reasons})`,
      status: STAGE_STATUS.FAIL,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'Reading the display EDID failed; check the cable, any adapter, or the display EDID.',
      shown: shownAs(
        'Failed',
        'The display information could not be read.',
        'Read failed',
        reasons,
      ),
    };
  } else {
    pinDdc = {
      id: SIGNAL_ID.DDC,
      pin: pinDdcName,
      level: 'EDID read OK',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: `EDID read succeeded${edid ? ` (${edid.rawBytes} bytes, checksum valid)` : ''}.`,
      shown: shownAs('OK', '', 'Read OK', edid ? `${edid.rawBytes} bytes, checksum valid` : ''),
    };
  }

  const laneText = laneLockText(lastAttr(events, 'lane_lock'));
  const clkDet = upper(lastAttr(events, 'clk_det') ?? '');
  const cedErr = lastAttr(events, 'ced_err') ?? null;
  const cedText = cedErr ? ` Character errors reported: ${cedErr}.` : '';
  const errorNote = cedErr ? counted(Number(cedErr), 'error') : '';
  const { locked, unlocked } = parseLaneLock(lastAttr(events, 'lane_lock'));
  const partly = locked.length > 0 && unlocked.length > 0;
  const lanesShort =
    locked.length || unlocked.length
      ? `${locked.length} of ${locked.length + unlocked.length} locked`
      : null;
  const frlOk = frlEvents.some((e) => upper(e.attrs?.result) === 'OK');
  const frlFail = frlEvents.some((e) => e.attrs?.result && upper(e.attrs?.result) !== 'OK');
  const pinLanesName = 'Pin 1–12 (Clock and data lanes)';
  let pinLanes;
  if (frlOk) {
    pinLanes = {
      id: SIGNAL_ID.LANES,
      pin: pinLanesName,
      level: laneText ?? 'FRL locked',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: `FRL link training succeeded.${cedText}`,
      shown: shownAs('OK', '', lanesShort ?? 'FRL locked', errorNote),
    };
  } else if (frlFail) {
    pinLanes = {
      id: SIGNAL_ID.LANES,
      pin: pinLanesName,
      level: `${laneText ?? 'FRL not locked'}${videoOn ? ' → TMDS' : ''}`,
      status: videoOn ? STAGE_STATUS.DEGRADED : STAGE_STATUS.FAIL,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: `${videoOn ? 'FRL link training failed.' : 'FRL link training failed and no video followed.'}${cedText}`,
      shown: shownAs(
        partly ? 'Partly locked' : 'Failed',
        videoOn
          ? 'The fast link failed, so the picture runs in a basic mode.'
          : 'The fast link failed and no picture followed.',
        lanesShort ?? 'Not locked',
        [
          unlocked.length ? `${unlocked.join(', ')} not locked` : null,
          errorNote,
          videoOn ? 'stepped down to TMDS' : 'no video followed',
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    };
  } else if (clkDet === 'HIGH' || clkDet === 'YES') {
    pinLanes = {
      id: SIGNAL_ID.LANES,
      pin: pinLanesName,
      level: 'TMDS clock detected',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'The display reports a TMDS clock.',
      shown: shownAs('OK', '', 'Clock detected'),
    };
  } else if (videoOn) {
    pinLanes = {
      id: SIGNAL_ID.LANES,
      pin: pinLanesName,
      level: 'Link up',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.INFERRED,
      detail: 'Video turned on, so the link carried a signal.',
      shown: shownAs('OK', 'From video turning on (inferred)', 'Link up'),
    };
  } else {
    pinLanes = notObserved(
      SIGNAL_ID.LANES,
      pinLanesName,
      clkDet
        ? 'The display reports no TMDS clock.'
        : 'No link training or clock status in this log.',
    );
  }

  const cecRaw = upper(
    events.find((e) => e.attrs?.cec || e.attrs?.cec_state)?.attrs.cec ??
      events.find((e) => e.attrs?.cec_state)?.attrs.cec_state ??
      header.cec ??
      '',
  );
  const pinCecName = 'Pin 13 (CEC)';
  let pinCec;
  if (cecRaw === 'STANDBY' || cecRaw === 'STANDBY_STORM' || cecRaw === 'LOW_STUCK') {
    pinCec = {
      id: SIGNAL_ID.CEC,
      pin: pinCecName,
      level: cecRaw === 'LOW_STUCK' ? 'Bus stuck' : 'Standby command',
      status: STAGE_STATUS.DEGRADED,
      basis: SIGNAL_BASIS.OBSERVED,
      detail:
        cecRaw === 'LOW_STUCK'
          ? 'The CEC bus is reported stuck; a faulty device in the chain may block it.'
          : 'A CEC standby command was reported; another TV or receiver may be turning the display off.',
      shown:
        cecRaw === 'LOW_STUCK'
          ? shownAs('Failed', 'Another device may be blocking control signals.', 'Bus stuck', 'CEC')
          : shownAs(
              'Standby sent',
              'Another device may be turning the display off.',
              'Standby command',
              'CEC',
            ),
    };
  } else if (cecRaw === 'BLOCKED' || cecRaw === 'OPEN' || cecRaw === 'NO_ACK') {
    pinCec = {
      id: SIGNAL_ID.CEC,
      pin: pinCecName,
      level: 'No response',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'No CEC response (CEC turned off on the display, or blocked by an adapter).',
      shown: shownAs('No response', 'Turned off on the display, or blocked by an adapter'),
    };
  } else if (cecRaw === 'IDLE' || cecRaw === 'OK') {
    pinCec = {
      id: SIGNAL_ID.CEC,
      pin: pinCecName,
      level: 'Idle',
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.OBSERVED,
      detail: 'The CEC bus is reported idle with no stray power commands.',
      shown: shownAs('OK', '', 'Idle', 'No stray power commands'),
    };
  } else if (edid?.cecPhysicalAddress) {
    pinCec = {
      id: SIGNAL_ID.CEC,
      pin: pinCecName,
      level: `Address ${edid.cecPhysicalAddress}`,
      status: STAGE_STATUS.OK,
      basis: SIGNAL_BASIS.INFERRED,
      detail: 'The EDID assigns a CEC address; bus activity is not in this log.',
      shown: shownAs(
        'Listed',
        'From EDID (inferred)',
        `Address ${edid.cecPhysicalAddress}`,
        'From EDID (inferred)',
      ),
    };
  } else {
    pinCec = notObserved(
      SIGNAL_ID.CEC,
      pinCecName,
      'Not in this log (most PC graphics outputs do not connect CEC).',
      STAGE_STATUS.SKIPPED,
    );
  }

  return [pin5v, pinHpd, pinDdc, pinLanes, pinCec];
}

/**
 * Writes the user's cable / cable length / adapter / frequency / timing picks into the log's `#` header.
 * Existing lines are never moved, so evidence line numbers stay the same as in the log the user
 * analyzed: values go into an existing header line, or into a new header line after the last line.
 * @param {{ cable?: string, cableLength?: string, adapter?: string, frequency?: string, timing?: string, customer?: string }} picks
 *   cable, cableLength, frequency and timing are header text (AUTO = no change); adapter is an ADAPTER_KINDS id and is written as that id;
 *   customer is free text (empty = no change).
 */
export function applyHardwareContextOverrides(
  rawText = '',
  {
    cable = AUTO,
    cableLength = AUTO,
    adapter = AUTO,
    frequency = AUTO,
    timing = AUTO,
    customer = '',
    symptom = '',
  } = {},
) {
  const adapterId = ADAPTER_KINDS.some((kind) => kind.id === adapter) ? adapter : null;
  const customerText = String(customer ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CUSTOMER_MAX_CHARS);
  const symptomText = String(symptom ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SYMPTOM_MAX_CHARS);
  const picks = [
    ['cable', cable && cable !== AUTO ? cable : null, /\bcable=("[^"]*"|\S+)/i],
    [
      'cable_length',
      cableLength && cableLength !== AUTO ? cableLength : null,
      /\bcable_length=("[^"]*"|\S+)/i,
    ],
    ['adapter', adapterId, /\b(?:adapter|pcon)=("[^"]*"|\S+)/i],
    ['frequency', frequency && frequency !== AUTO ? frequency : null, /\bfrequency=("[^"]*"|\S+)/i],
    ['timing', timing && timing !== AUTO ? timing : null, /\btiming=("[^"]*"|\S+)/i],
    ['customer', customerText || null, /\bcustomer=("[^"]*"|\S+)/i],
    ['symptom', symptomText || null, /\bsymptom=("[^"]*"|\S+)/i],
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
    else {
      // "# edid=" 줄은 16진수만 두어야 EDID 입력으로 읽히므로, 새 키는 다른 머리줄에 붙입니다.
      const target = headerIndexes.findLast((i) => !/\bedid=/i.test(lines[i])) ?? headerIndexes[0];
      lines[target] += ` ${key}=${quoted(value)}`;
    }
  }
  return lines.join('\n');
}
