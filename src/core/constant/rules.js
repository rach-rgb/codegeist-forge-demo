/** 분석 규칙 id, 우선순위, 판정 기준값. 규칙 id 는 여기서만 정의합니다. */

export const RULE_ID = {
  HPD_STORM: 'R1',
  EDID_FAIL: 'R2',
  NO_VIDEO_AFTER_FRL: 'R3',
  TMDS_FALLBACK: 'R4',
  HDCP_FAIL: 'R5',
  NO_EDID_AFTER_HPD: 'R6',
  NO_VIDEO_AFTER_RESUME: 'R7',
  MODE_DOWNGRADE: 'R8',
  SOURCE_DRIVER_RESET: 'R9',
};

/** Jira 우선순위 이름 */
export const PRIORITY = {
  HIGHEST: 'Highest',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  LOWEST: 'Lowest',
};
/** 높은 순서 */
export const PRIORITY_ORDER = Object.values(PRIORITY);

export const HPD_STORM_WINDOW_MS = 2000;
export const HPD_STORM_TOGGLES = 6;
export const EDID_WAIT_MS = 2000;
export const MAX_EVIDENCE_LINES = 20;
/** 규칙이 따로 정하지 않았을 때 판정에 필요한 최소 근거 줄 수 (판정 게이트·인과 주장 검사·가설이 같이 씀) */
export const DEFAULT_MIN_EVIDENCE = 3;
/** 절전 복귀 뒤 이 시간 안의 실패만 복귀 실패(R7)로 봅니다. */
export const RESUME_FAIL_WINDOW_MS = 10000;
/** 소스 오류 뒤 이 시간 안에 화면이 꺼지거나 연결이 끊기면 그 오류의 결과로 봅니다 (R9). */
export const SOURCE_ERROR_EFFECT_MS = 5000;
