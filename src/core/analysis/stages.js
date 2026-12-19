import {
  CAPTURE,
  OBSERVABLE_STAGES,
  STAGE,
  STAGE_IDS,
  STAGE_LABELS,
  STAGE_STATUS,
} from '../constant/stages';
import { EVENT } from '../constant/events';

/**
 * HDMI 연결 단계 판정.
 * HPD → EDID → 링크(FRL 또는 TMDS) → HDCP → VIDEO 순서로 각 단계의 상태를 정합니다.
 * 단계 id 와 상태 값은 constant/stages.js 에 있습니다.
 */

/** 단계 이름 (모르는 id 는 그대로) */
export const stageLabel = (id) => STAGE_LABELS[id] ?? id;

/** [{ id, label }] */
export const STAGES = STAGE_IDS.map((id) => ({ id, label: STAGE_LABELS[id] }));

export const upper = (value) => String(value ?? '').toUpperCase();

/** 머리줄 capture 값이 Windows PC 리포트(수집 프로그램이 만든 것)인지 */
export const isPcWindowsCapture = (capture) =>
  String(capture ?? '').toLowerCase() === CAPTURE.PC_WINDOWS;

/** 로그 출처(# capture=)로 볼 수 있는 단계 id. 모르는 출처나 머리줄이 없으면 모든 단계 */
export const observableStagesOf = (capture) =>
  OBSERVABLE_STAGES[String(capture ?? '').toLowerCase()] ?? STAGE_IDS;
const isOk = (event) => upper(event.attrs.result) === 'OK';
export const isFail = (event) => event.attrs.result !== undefined && !isOk(event);
export const isHpdHigh = (event) => event.type === EVENT.HPD && upper(event.attrs.state) === 'HIGH';
export const isVideoOn = (event) => event.type === EVENT.VIDEO && upper(event.attrs.state) === 'ON';
export const isVideoOff = (event) =>
  event.type === EVENT.VIDEO && upper(event.attrs.state) === 'OFF';
export const isHpdLow = (event) => event.type === EVENT.HPD && upper(event.attrs.state) === 'LOW';
/** 마지막 링크 훈련이 성공했는지. 앞선 실패는 복구된 것으로, 뒤의 실패는 현재 상태로 봅니다. */
export const isLinkTrained = (events) => {
  const last = events.findLast((e) => e.type === EVENT.FRL_TRAIN);
  return Boolean(last) && isOk(last);
};

const ofType = (events, type) => events.filter((e) => e.type === type);

function hpdStatus(events, hpdStorm) {
  if (hpdStorm) return STAGE_STATUS.FAIL;
  return events.some(isHpdHigh) ? STAGE_STATUS.OK : STAGE_STATUS.MISSING;
}

function edidStatus(events) {
  const reads = ofType(events, EVENT.EDID_READ);
  if (reads.length === 0) return STAGE_STATUS.MISSING;
  return reads.some(isOk) ? STAGE_STATUS.OK : STAGE_STATUS.FAIL;
}

function linkStatus(events, videoOn) {
  const trains = ofType(events, EVENT.FRL_TRAIN);
  const fallback = ofType(events, EVENT.TMDS_FALLBACK).length > 0;
  if (isLinkTrained(events)) return STAGE_STATUS.OK;
  if (trains.length > 0) {
    if (fallback && videoOn) return STAGE_STATUS.DEGRADED;
    return STAGE_STATUS.FAIL;
  }
  // FRL 을 시도하지 않은 TMDS 연결: 다음 단계가 진행됐으면 성공으로 봅니다.
  if (fallback || videoOn || ofType(events, EVENT.HDCP_AUTH).length > 0) return STAGE_STATUS.OK;
  return STAGE_STATUS.MISSING;
}

function hdcpStatus(events, videoOn) {
  const auths = ofType(events, EVENT.HDCP_AUTH);
  if (auths.length === 0) return videoOn ? STAGE_STATUS.SKIPPED : STAGE_STATUS.MISSING;
  return auths.some(isOk) ? STAGE_STATUS.OK : STAGE_STATUS.FAIL;
}

/**
 * 단계별 상태와 "마지막 성공 단계 / 처음 실패한 단계" 를 돌려줍니다.
 * 로그 출처로 볼 수 없는 단계는 unobserved 로 두고, 마지막 성공·처음 실패 계산에서 건너뜁니다.
 * @param {Array} events parseLog 의 events
 * @param {{ hpdStorm?: boolean, observable?: string[] }} options R1(HPD 스톰) 판정 결과, 볼 수 있는 단계
 */
export function evaluateStages(events, { hpdStorm = false, observable = STAGE_IDS } = {}) {
  const videoOn = events.some(isVideoOn);
  const status = {
    [STAGE.HPD]: hpdStatus(events, hpdStorm),
    [STAGE.EDID]: edidStatus(events),
    [STAGE.LINK]: linkStatus(events, videoOn),
    [STAGE.HDCP]: hdcpStatus(events, videoOn),
    [STAGE.VIDEO]: videoOn ? STAGE_STATUS.OK : STAGE_STATUS.MISSING,
  };

  const stages = STAGES.map((stage) => ({
    ...stage,
    status: observable.includes(stage.id) ? status[stage.id] : STAGE_STATUS.UNOBSERVED,
  }));
  const passed = (s) =>
    [STAGE_STATUS.OK, STAGE_STATUS.DEGRADED, STAGE_STATUS.SKIPPED].includes(s.status);

  let lastOk = null;
  for (const stage of stages) {
    if (stage.status === STAGE_STATUS.UNOBSERVED) continue;
    if (!passed(stage)) break;
    lastOk = stage.id;
  }
  const firstFail =
    stages.find((s) => s.status === STAGE_STATUS.FAIL)?.id ??
    stages.find((s) => s.status === STAGE_STATUS.MISSING)?.id ??
    null;

  return { stages, lastOk, firstFail: firstFail ?? null, videoOn };
}
