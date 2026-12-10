/** HDMI 연결 단계 id, 이름, 상태 값. 단계 id 는 여기서만 정의합니다. */

export const STAGE = {
  HPD: 'hpd',
  EDID: 'edid',
  LINK: 'link',
  HDCP: 'hdcp',
  VIDEO: 'video',
};

/** 단계 id → 이름 (순서대로) */
export const STAGE_LABELS = {
  [STAGE.HPD]: 'HPD',
  [STAGE.EDID]: 'EDID',
  [STAGE.LINK]: 'Link (FRL/TMDS)',
  [STAGE.HDCP]: 'HDCP',
  [STAGE.VIDEO]: 'VIDEO',
};
export const STAGE_IDS = Object.keys(STAGE_LABELS);

/**
 * 단계 상태 값
 *   ok        성공
 *   degraded  성공했지만 낮은 품질로 (예: FRL 실패 후 TMDS 폴백)
 *   fail      실패
 *   skipped   로그에 없지만 다음 단계가 성공해 건너뛴 것으로 봄 (예: HDCP 없는 콘텐츠)
 *   missing   도달하지 못함
 */
export const STAGE_STATUS = {
  OK: 'ok',
  DEGRADED: 'degraded',
  FAIL: 'fail',
  SKIPPED: 'skipped',
  MISSING: 'missing',
};

/** 단계 상태별 문구 (티켓 본문, 단계 그림) */
export const STATUS_TEXT = {
  [STAGE_STATUS.OK]: 'Passed',
  [STAGE_STATUS.DEGRADED]: 'Passed (degraded)',
  [STAGE_STATUS.FAIL]: 'Failed',
  [STAGE_STATUS.SKIPPED]: 'Not in log (skipped)',
  [STAGE_STATUS.MISSING]: 'Not reached',
};

/** 신호 점검 항목의 근거 수준: 로그에 보고된 값 / 다른 이벤트로 추론한 값 / 로그에 없음 */
export const SIGNAL_BASIS = {
  OBSERVED: 'observed',
  INFERRED: 'inferred',
  NOT_OBSERVED: 'not-observed',
};
export const SIGNAL_BASIS_LABELS = {
  [SIGNAL_BASIS.OBSERVED]: 'Observed',
  [SIGNAL_BASIS.INFERRED]: 'Inferred',
  [SIGNAL_BASIS.NOT_OBSERVED]: 'Not observed',
};
