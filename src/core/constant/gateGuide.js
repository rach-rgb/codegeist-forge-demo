/** 판정 게이트 안내(일반 사용자 탭)와 흐름 그림이 쓰는 문구. 결정 키별 문구는 여기서만 정의합니다. */

/** 안내 종류 */
export const GUIDE_KIND = {
  PROVEN: 'proven',
  FIXED: 'fixed',
  NO_FIX: 'noFix',
  NORMAL: 'normal',
  NEED_INFO: 'needInfo',
};

/** 안내 카드의 제목 */
export const GUIDE_TITLES = {
  [GUIDE_KIND.PROVEN]: 'Try this first',
  [GUIDE_KIND.FIXED]: 'Similar tickets were fixed like this',
  [GUIDE_KIND.NO_FIX]: 'No known fix for this symptom yet',
  [GUIDE_KIND.NORMAL]: 'No problem found in this log',
  [GUIDE_KIND.NEED_INFO]: 'We need a bit more information',
};

/** 흐름 그림의 결정 배지 */
export const ROUTE_BADGES = {
  new: 'New ticket',
  add: 'Join ticket',
  hold: 'Wait',
  normal: 'Normal',
};

/** 흐름 그림 상자의 작은 제목 */
export const FLOW_TITLES = {
  log: 'This log',
  similar: 'Similar tickets',
  causes: 'Known causes',
  fixers: 'Who fixed it',
  route: 'Routing',
};

/** 흐름 그림의 출처 문구 */
export const SOURCE_TEXT = { twg: 'via Teamwork Graph', jql: 'via Jira search' };
