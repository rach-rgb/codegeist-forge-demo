/** 로그 이벤트 이름. 파서가 알아보는 이벤트와 분석 코드가 같은 값을 씁니다. */
export const EVENT = {
  RESUME: 'RESUME',
  HPD: 'HPD',
  EDID_READ: 'EDID_READ',
  MODE_REQUEST: 'MODE_REQUEST',
  FRL_TRAIN: 'FRL_TRAIN',
  TMDS_FALLBACK: 'TMDS_FALLBACK',
  HDCP_AUTH: 'HDCP_AUTH',
  VIDEO: 'VIDEO',
  ERROR: 'ERROR',
};

export const KNOWN_EVENTS = Object.values(EVENT);
