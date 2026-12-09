/** 이 앱이 만든 사례 티켓의 라벨. 중복 후보·해결 이력 검색이 같은 라벨을 쓰므로 만드는 쪽과 찾는 쪽이 이 파일을 함께 씁니다. */

/** 이 앱이 만든 티켓 표시 */
export const TRACKING_LABEL = 'display-evidence';
export const BASE_LABELS = ['hdmi', TRACKING_LABEL];

/** 단계 라벨. 예: "stage-link" */
export const stageTicketLabel = (stage) => `stage-${stage}`;
/** 규칙 라벨. 예: "rule-r4" */
export const ruleTicketLabel = (ruleId) => `rule-${String(ruleId).toLowerCase()}`;
