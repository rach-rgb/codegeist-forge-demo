/** 이슈 속성에 저장하는 값의 키와 한도. 둘 이상의 파일이 씁니다. */

/** 분석 결과를 저장하는 이슈 속성 키 */
export const ANALYSIS_PROPERTY = 'hdmi-analysis';
/** 판정 기록(결정·판단 제공자·Verdict)을 저장하는 이슈 속성 키. 같은 이슈에 계속 덧붙입니다. */
export const VERDICT_PROPERTY = 'hdmi-verdict';
/** 원인 노드(알려진 원인 티켓)의 제목·분류를 저장하는 이슈 속성 키 */
export const CAUSE_PROPERTY = 'hdmi-cause';
/** 사례 티켓의 원인 확정(원인 노드, 대책, 검증 여부, 기기 정보)을 저장하는 이슈 속성 키. manifest 가 JQL 용으로 색인합니다. */
export const RESOLUTION_PROPERTY = 'hdmi-resolution';
/** 이슈 속성 값 한도(32KB) 안에 들도록 원본 로그는 이 길이까지만 저장합니다. 화면의 길이 경고도 이 값을 씁니다. */
export const STORED_LOG_CHARS = 12000;
