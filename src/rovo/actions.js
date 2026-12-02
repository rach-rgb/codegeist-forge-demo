import { fetchIssue } from '../services/jira';
import { searchPages } from '../services/confluence';

/**
 * Rovo action 핸들러는 (payload, context) 를 받습니다.
 * - payload: manifest 의 inputs 값 + payload.context (Jira/Confluence 화면 정보)
 * - 입력값은 LLM 이 채우므로 권한 판단에 쓰지 않습니다. 호출은 모두 asUser 입니다.
 * 반환값(문자열 또는 JSON)은 Rovo 가 자연어 답변으로 바꿉니다.
 */

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

export function resolveIssueKey(payload = {}) {
  const fromInput = String(payload.issueKey ?? '').trim().toUpperCase();
  if (ISSUE_KEY.test(fromInput)) {
    return fromInput;
  }
  const fromContext = payload.context?.jira?.issueKey;
  return fromContext ? String(fromContext) : null;
}

/** action get-issue-context: 이슈 정보 + 관련 Confluence 페이지 */
export async function getIssueContext(payload) {
  const issueKey = resolveIssueKey(payload);
  if (!issueKey) {
    return { error: 'Issue key not found. Ask the user which Jira issue to look at.' };
  }

  const issue = await fetchIssue(issueKey);
  if (issue.error) {
    return issue;
  }
  const related = await searchPages(issue.summary);
  return { issue, relatedPages: related.pages, confluenceError: related.error };
}

/** action search-confluence: 자유 검색어로 Confluence 페이지 검색 */
export async function searchConfluence(payload = {}) {
  const query = String(payload.query ?? '').trim();
  if (!query) {
    return { error: 'Search query is empty.' };
  }
  return searchPages(query, 8);
}
