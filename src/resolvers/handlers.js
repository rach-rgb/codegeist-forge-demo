import { fetchIssue } from '../services/jira';
import { searchPagesWithFallback } from '../services/confluence';
import { getAssignedWorkItems } from '../services/teamworkGraph';

export { toSummary } from '../services/jira';

const NO_ISSUE = { error: '이슈 컨텍스트를 찾을 수 없습니다.' };

/** invoke('getIssueSummary'): 현재 이슈의 요약·상태·담당자·댓글 수 */
export async function getIssueSummary({ context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) {
    return NO_ISSUE;
  }
  return fetchIssue(issueKey);
}

/** invoke('getRelatedPages'): 이슈 요약으로 검색한 Confluence 페이지 (없으면 최근 페이지) */
export async function getRelatedPages({ context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) {
    return NO_ISSUE;
  }
  const issue = await fetchIssue(issueKey);
  if (issue.error) {
    return issue;
  }
  return searchPagesWithFallback(issue.summary);
}

/** invoke('getMyGraphWork'): Teamwork Graph 로 조회한 현재 사용자의 담당 업무 */
export async function getMyGraphWork({ context }) {
  return getAssignedWorkItems(context?.accountId);
}
