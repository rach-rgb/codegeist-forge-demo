/** 프로젝트 페이지의 케이블·발생 빈도 선택값. 선택값(value)은 로그 머리줄에 그대로 기록됩니다. */

/** 선택하지 않음 (자동 감지) */
export const AUTO = 'auto';

export const CABLE_OPTIONS = [
  { value: AUTO, label: 'Auto-detect / Unknown (no manual input needed)' },
  { value: 'HDMI 2.1 Ultra High Speed (Certified)', label: 'Certified Ultra High Speed HDMI 2.1' },
  {
    value: 'Standard / Bundled HDMI (Uncertified)',
    label: 'Standard / Bundled HDMI (Uncertified)',
  },
  { value: 'Long Copper HDMI (>= 3m)', label: 'Long Copper HDMI Cable (≥ 3m)' },
  { value: 'Active Optical / Retimer HDMI (AOC)', label: 'Active Optical / Retimer HDMI Cable' },
];

export const FREQUENCY_OPTIONS = [
  { value: AUTO, label: 'Auto / Unknown (no manual input needed)' },
  { value: 'Every time (100% reproducible)', label: 'Every time (100% reproducible)' },
  { value: 'Intermittent (1 in 5–10 attempts)', label: 'Intermittent (1 in 5–10 attempts)' },
  { value: 'Only after Sleep / Standby resume', label: 'Only after Sleep / Standby resume' },
  { value: 'Only after thermal warm-up (>15 min)', label: 'Only after thermal warm-up (>15 min)' },
];

/** 고객사 입력 길이 한도 */
export const CUSTOMER_MAX_CHARS = 60;

/** Check my PC 의 증상 입력 길이 한도 */
export const SYMPTOM_MAX_CHARS = 200;

/** customer 는 자유 입력이라 빈 문자열이 "입력 없음" 입니다. */
export const NO_HARDWARE_PICKS = { cable: AUTO, adapter: AUTO, frequency: AUTO, customer: '' };

/** 케이블 판정 상태 */
export const CABLE_STATUS = {
  VERIFIED: 'verified',
  SUSPECT: 'suspect',
  OK: 'ok',
};
