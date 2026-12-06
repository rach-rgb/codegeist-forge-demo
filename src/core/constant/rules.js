/** 분석 규칙 id, 우선순위, 판정 기준값. 규칙 id 는 여기서만 정의합니다. */

export const RULE_ID = {
  HPD_STORM: 'R1',
  EDID_FAIL: 'R2',
  NO_VIDEO_AFTER_FRL: 'R3',
  TMDS_FALLBACK: 'R4',
  HDCP_FAIL: 'R5',
  NO_EDID_AFTER_HPD: 'R6',
};

export const PRIORITY_ORDER = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

export const HPD_STORM_WINDOW_MS = 2000;
export const HPD_STORM_TOGGLES = 6;
export const EDID_WAIT_MS = 2000;
export const MAX_EVIDENCE_LINES = 20;
