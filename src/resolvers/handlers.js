import api, { route } from '@forge/api';

/**
 * 프런트엔드에서 invoke('getIssueSummary') 로 호출합니다.
 * 현재 이슈의 요약·상태·담당자·댓글 수를 반환합니다.
 */
export async function getIssueSummary({ context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) {
    return { error: '이슈 컨텍스트를 찾을 수 없습니다.' };
  }

  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,comment`);

  if (!response.ok) {
    return { error: `Jira API 오류 (${response.status})` };
  }

  const { fields } = await response.json();
  return toSummary(issueKey, fields);
}

/** Jira 응답의 fields 를 UI 에 필요한 형태로 변환합니다. */
export function toSummary(issueKey, fields = {}) {
  return {
    key: issueKey,
    summary: fields.summary ?? '',
    status: fields.status?.name ?? '알 수 없음',
    assignee: fields.assignee?.displayName ?? '미지정',
    commentCount: fields.comment?.total ?? 0,
  };
}
