/** 앱이 데모용으로 만든 티켓에 붙는 라벨. 데모 값을 다시 채울 때 이 라벨이 붙은 티켓만 지웁니다. */

/** 데모 이력(가상 과거 티켓) 공통 라벨. v2: 영어 전용 데모 이력 */
export const SEED_LABEL = 'hdmi-demo-seed-v2';
/** 내장 샘플에서 만든 이슈(Rovo 포함)의 라벨 */
export const DEMO_ISSUE_LABEL = 'hdmi-demo-sample';
/** 데모 값을 채우기 전에 지우는 티켓의 라벨 */
export const DEMO_LABELS = [SEED_LABEL, DEMO_ISSUE_LABEL];

/** 데모 이슈 소유권 확인용 Jira Issue Property 키 및 고정 값 */
export const DEMO_OWNER_PROPERTY = 'hdmi-demo-owner';
export const DEMO_OWNER_APP = 'hdmi-log-analyzer';
export const DEMO_OWNER_VERSION = 1;
export const DEMO_OWNER_KINDS = ['seed', 'cause', 'sample'];
