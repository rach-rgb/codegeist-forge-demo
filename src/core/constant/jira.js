/** Jira 키 형식과 이슈 글 위치. 둘 이상의 파일이 씁니다. */

/** 이슈 키. 예: PROJ-123 */
export const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
/** 프로젝트 키. 예: PROJ */
export const PROJECT_KEY = /^[A-Z][A-Z0-9_]+$/;

/** 이슈 안에서 로그를 찾은 곳 */
export const ISSUE_TEXT = { DESCRIPTION: 'description', COMMENT: 'comment' };
/** 로그를 찾은 곳의 이름 (화면·Rovo 응답) */
export const ISSUE_TEXT_LABELS = {
  [ISSUE_TEXT.DESCRIPTION]: 'the issue description',
  [ISSUE_TEXT.COMMENT]: 'a comment',
};
