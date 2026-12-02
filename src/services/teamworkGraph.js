import api from '@forge/api';

/**
 * Teamwork Graph 큐레이티드 쿼리 (Preview).
 * 새 앱은 raw cypherQuery 를 쓸 수 없어서 큐레이티드 필드를 사용합니다.
 * 필요 scope: read:graph:user:atlassian, read:graph:issue:jira
 * scope 가 빠지면 오류 없이 빈 결과가 옵니다.
 * 필드 이름은 JiraWorkItem 객체 타입 레퍼런스 기준입니다 (curated-queries 문서 예시의 `title` 은 실제 API 에 없음).
 */
export const ASSIGNED_WORK_QUERY = `
query codegeistDemo_assignedWork($userId: ID!) {
  atlassianUserAssignedJiraWorkItems(userId: $userId, first: 10) {
    edges {
      node {
        __typename
        ... on JiraWorkItem {
          id
          key
          summary
          webUrl
          status {
            name
          }
        }
      }
    }
  }
}`;

export function toUserAri(accountId) {
  return `ari:cloud:identity::user/${accountId}`;
}

/** GraphQL 응답을 단순 목록으로 바꿉니다. */
export function toWorkItems(body = {}) {
  const edges = body.data?.atlassianUserAssignedJiraWorkItems?.edges ?? [];
  return edges
    .map((edge) => edge?.node)
    .filter((node) => node && node.__typename === 'JiraWorkItem')
    .map((node) => ({
      id: node.id,
      key: node.key ?? null,
      summary: node.summary ?? '(제목 없음)',
      url: node.webUrl ?? null,
      status: node.status?.name ?? '알 수 없음',
    }));
}

/**
 * 현재 사용자에게 할당된 Jira 작업을 Teamwork Graph 로 조회합니다.
 * Teamwork Graph 는 항상 사용자 권한(asUser)으로만 호출할 수 있습니다.
 */
export async function getAssignedWorkItems(accountId) {
  if (!accountId) {
    return { error: '사용자 정보를 찾을 수 없습니다.', items: [] };
  }

  const response = await api
    .asUser()
    .requestTeamworkGraph(ASSIGNED_WORK_QUERY, { userId: toUserAri(accountId) });

  if (!response.ok) {
    return { error: `Teamwork Graph API 오류 (${response.status})`, items: [] };
  }

  const body = await response.json();
  if (body.errors?.length) {
    return { error: body.errors.map((e) => e.message).join('; '), items: toWorkItems(body) };
  }
  return { items: toWorkItems(body) };
}
