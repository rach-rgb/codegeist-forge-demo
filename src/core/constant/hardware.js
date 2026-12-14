/**
 * 프로젝트 페이지의 케이블·발생 빈도·발생 시점 선택값. 선택값(value)은 로그 머리줄에 그대로 기록됩니다.
 * 알려진 원인의 "같은 케이블" 비교는 글자 비교이므로 샘플 로그와 데모 이력도 이 값을 씁니다.
 */

/** 선택하지 않음 (자동 감지) */
export const AUTO = 'auto';

const options = (...texts) => texts.map((text) => ({ value: text, label: text }));

/** 케이블에 적힌 등급 (`cable=`) */
export const CABLE_GRADE = {
  ULTRA: 'Ultra High Speed',
  PREMIUM: 'Premium High Speed',
  HIGH: 'High Speed',
  UNKNOWN: 'No label or not sure',
};
export const CABLE_OPTIONS = options(...Object.values(CABLE_GRADE));

/** 케이블 길이 (`cable_length=`) */
export const CABLE_LENGTH_OPTIONS = options('Under 3 m', '3 m or more');

/** 얼마나 자주 (`frequency=`) */
export const FREQUENCY_OPTIONS = options('Every time', 'Sometimes', 'Only once');

/** 언제 (`timing=`) */
export const TIMING_OPTIONS = options(
  'After sleep',
  'After using it for a while',
  'When plugging in',
  'At startup',
  'When changing resolution or refresh rate',
  'When playing protected video',
  'No clear pattern',
);

/** 고객사 입력 길이 한도 */
export const CUSTOMER_MAX_CHARS = 60;

/** Check my PC 의 증상 입력 길이 한도 */
export const SYMPTOM_MAX_CHARS = 200;

/** customer 는 빈 문자열이 "입력 없음" 입니다. */
export const NO_HARDWARE_PICKS = {
  cable: AUTO,
  cableLength: AUTO,
  adapter: AUTO,
  frequency: AUTO,
  timing: AUTO,
  customer: '',
};

/** 케이블 판정 상태 */
export const CABLE_STATUS = {
  VERIFIED: 'verified',
  SUSPECT: 'suspect',
  OK: 'ok',
};

/** The cable the user (or the log) declares is already a certified Ultra High Speed one. */
export const isCertifiedCable = (header) => hasCableGrade(header, CABLE_GRADE.ULTRA);

/** The declared cable carries this grade name (any letter case, any extra words). */
export const hasCableGrade = (header, grade) =>
  String(header?.cable ?? '')
    .toLowerCase()
    .includes(grade.toLowerCase());
