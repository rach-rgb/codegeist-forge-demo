/** 재현 결과 키와 이름. 결과 키는 여기서만 정의합니다. */

export const OUTCOME = {
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
  NEEDS_MORE_DATA: 'needs-more-data',
};

export const OUTCOME_LABELS = {
  [OUTCOME.CONFIRMED]: 'Confirmed (reproduced, cause is right)',
  [OUTCOME.REJECTED]: 'Rejected (not the cause)',
  [OUTCOME.NEEDS_MORE_DATA]: 'Needs more data',
};
export const OUTCOME_KEYS = Object.keys(OUTCOME_LABELS);
