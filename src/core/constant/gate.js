/** 판정 게이트의 조회 범위와 임계값. 판정 로직·Jira·Teamwork Graph 호출이 함께 씁니다. */

/** 중복 후보 JQL 검색 상한 (건) */
export const DUPLICATE_SEARCH_LIMIT = 25;
/** 해결 이력 JQL 검색 상한 (건) */
export const HISTORY_SEARCH_LIMIT = 10;
/** 화면에 보여줄 해결 이력 수 */
export const HISTORY_SHOWN = 5;
/** 조치 문구(마지막 코멘트)를 읽어 올 이력 수 */
export const HISTORY_WITH_NOTES = 3;

/** Teamwork Graph 한 번에 받는 상한 (API 최대 25). 더 필요하면 커서(after)로 다음 페이지를 읽습니다. */
export const TWG_PAGE_SIZE = 25;
/** 작업 항목 목록을 읽는 최대 페이지 수 (25 x 4 = 100건) */
export const TWG_MAX_PAGES = 4;
/** 팀원까지 읽는 팀 수 (팀마다 팀원·담당 수 조회가 붙어 호출이 늘어납니다) */
export const TWG_MAX_TEAMS = 3;
/** 팀마다 읽는 팀원 수 */
export const TWG_MAX_MEMBERS = 5;

/** 판정 게이트의 결정 키 */
export const DECISION = {
  NEW: 'new',
  ADD: 'add',
  HOLD: 'hold',
  NORMAL: 'normal',
};
