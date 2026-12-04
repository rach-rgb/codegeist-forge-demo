/**
 * HDMI connection stage evaluation.
 * Decides the status of each stage in order: HPD → EDID → Link (FRL or TMDS) → HDCP → VIDEO.
 *
 * Status values
 *   ok        succeeded
 *   degraded  succeeded at a lower quality (e.g. TMDS fallback after FRL failure)
 *   fail      failed
 *   skipped   not in the log, but a later stage succeeded so it was skipped (e.g. content without HDCP)
 *   missing   never reached
 */

export const STAGES = [
  { id: 'hpd', label: 'HPD' },
  { id: 'edid', label: 'EDID' },
  { id: 'link', label: 'Link (FRL/TMDS)' },
  { id: 'hdcp', label: 'HDCP' },
  { id: 'video', label: 'VIDEO' },
];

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
  // TMDS link without an FRL attempt: if a later stage progressed, treat it as ok.
  if (fallback || videoOn || ofType(events, 'HDCP_AUTH').length > 0) return 'ok';
  return 'missing';
}

function hdcpStatus(events, videoOn) {
  const auths = ofType(events, 'HDCP_AUTH');
  if (auths.length === 0) return videoOn ? 'skipped' : 'missing';
  return auths.some(isOk) ? 'ok' : 'fail';
}

/**
 * Returns the status of each stage plus the "last passed stage" and "first failed stage".
 * @param {Array} events events from parseLog
 * @param {{ hpdStorm?: boolean }} options result of R1 (HPD storm)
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
