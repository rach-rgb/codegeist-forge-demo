/**
 * HDMI 연결 단계 판정.
 * HPD → EDID → 링크(FRL 또는 TMDS) → HDCP → VIDEO 순서로 각 단계의 상태를 정합니다.
 *
 * 상태 값
 *   ok        성공
 *   degraded  성공했지만 낮은 품질로 (예: FRL 실패 후 TMDS 폴백)
 *   fail      실패
 *   skipped   로그에 없지만 다음 단계가 성공해 건너뛴 것으로 봄 (예: HDCP 없는 콘텐츠)
 *   missing   도달하지 못함
 */

/** 단계 id → 이름 (순서대로) */
export const STAGE_LABELS = {
  hpd: 'HPD',
  edid: 'EDID',
  link: 'Link (FRL/TMDS)',
  hdcp: 'HDCP',
  video: 'VIDEO',
};
export const STAGE_IDS = Object.keys(STAGE_LABELS);

/** 단계 이름 (모르는 id 는 그대로) */
export const stageLabel = (id) => STAGE_LABELS[id] ?? id;

/** [{ id, label }] */
export const STAGES = STAGE_IDS.map((id) => ({ id, label: STAGE_LABELS[id] }));

const upper = (value) => String(value ?? '').toUpperCase();
export const isOk = (event) => upper(event.attrs.result) === 'OK';
export const isFail = (event) => event.attrs.result !== undefined && !isOk(event);
export const isHpdHigh = (event) => event.type === 'HPD' && upper(event.attrs.state) === 'HIGH';
export const isVideoOn = (event) => event.type === 'VIDEO' && upper(event.attrs.state) === 'ON';

const ofType = (events, type) => events.filter((e) => e.type === type);

function hpdStatus(events, hpdStorm) {
  if (hpdStorm) return 'fail';
  return events.some(isHpdHigh) ? 'ok' : 'missing';
}

function edidStatus(events) {
  const reads = ofType(events, 'EDID_READ');
  if (reads.length === 0) return 'missing';
  return reads.some(isOk) ? 'ok' : 'fail';
}

function linkStatus(events, videoOn) {
  const trains = ofType(events, 'FRL_TRAIN');
  const fallback = ofType(events, 'TMDS_FALLBACK').length > 0;
  if (trains.some(isOk)) return 'ok';
  if (trains.length > 0) {
    if (fallback && videoOn) return 'degraded';
    return 'fail';
  }
  // FRL 을 시도하지 않은 TMDS 연결: 다음 단계가 진행됐으면 성공으로 봅니다.
  if (fallback || videoOn || ofType(events, 'HDCP_AUTH').length > 0) return 'ok';
  return 'missing';
}

function hdcpStatus(events, videoOn) {
  const auths = ofType(events, 'HDCP_AUTH');
  if (auths.length === 0) return videoOn ? 'skipped' : 'missing';
  return auths.some(isOk) ? 'ok' : 'fail';
}

/**
 * 단계별 상태와 "마지막 성공 단계 / 처음 실패한 단계" 를 돌려줍니다.
 * @param {Array} events parseLog 의 events
 * @param {{ hpdStorm?: boolean }} options R1(HPD 스톰) 판정 결과
 */
export function evaluateStages(events, { hpdStorm = false } = {}) {
  const videoOn = events.some(isVideoOn);
  const status = {
    hpd: hpdStatus(events, hpdStorm),
    edid: edidStatus(events),
    link: linkStatus(events, videoOn),
    hdcp: hdcpStatus(events, videoOn),
    video: videoOn ? 'ok' : 'missing',
  };

  const stages = STAGES.map((stage) => ({ ...stage, status: status[stage.id] }));
  const passed = (s) => ['ok', 'degraded', 'skipped'].includes(s.status);

  let lastOk = null;
  for (const stage of stages) {
    if (!passed(stage)) break;
    lastOk = stage.id;
  }
  const firstFail =
    stages.find((s) => s.status === 'fail')?.id ??
    stages.find((s) => s.status === 'missing')?.id ??
    null;

  return { stages, lastOk, firstFail: firstFail ?? null, videoOn };
}
