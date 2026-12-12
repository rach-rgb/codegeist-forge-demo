/** 판정 게이트 안내(일반 사용자 탭)와 흐름 그림이 쓰는 문구. 결정 키별 문구는 여기서만 정의합니다. */

/** 안내 종류 */
export const GUIDE_KIND = {
  PROVEN: 'proven',
  FIXED: 'fixed',
  CHECKS: 'checks',
  NORMAL: 'normal',
  NEED_INFO: 'needInfo',
};

/** 안내 카드의 제목 */
export const GUIDE_TITLES = {
  [GUIDE_KIND.PROVEN]: 'Try this first',
  [GUIDE_KIND.FIXED]: 'Similar tickets were fixed like this',
  [GUIDE_KIND.CHECKS]: 'Quick checks to try',
  [GUIDE_KIND.NORMAL]: 'No problem found in this log',
  [GUIDE_KIND.NEED_INFO]: 'We need a bit more information',
};

/** 결정별로 사용자가 보게 될 일 (티켓을 올린 뒤) */
export const ROUTE_TEXT = {
  new: 'A new ticket will be opened',
  add: 'Your report will be added to a ticket that is already open',
  hold: 'Nothing is filed yet',
  normal: 'No ticket is needed',
};

/** 흐름 그림의 결정 배지 */
export const ROUTE_BADGES = {
  new: 'New ticket',
  add: 'Add evidence',
  hold: 'Hold',
  normal: 'Normal',
};

/** 안내와 흐름 그림이 함께 쓰는 처리 단계 */
export const PROGRESS_STEPS = ['Received', 'Assigned', 'In progress', 'Done'];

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
