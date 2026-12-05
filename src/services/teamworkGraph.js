import api from '@forge/api';

/**
 * Teamwork Graph 큐레이티드 쿼리 (Preview). 판정 게이트에 팀 맥락을 넣습니다.
 *
 * - 새 앱은 raw cypherQuery 를 쓸 수 없어 큐레이티드 필드만 씁니다. 모든 필드는 first ≤ 25.
 * - 항상 사용자 권한(asUser)으로 호출하고, 결과는 보는 사람 권한으로 걸러집니다.
 * - scope 가 빠지면 오류 없이 빈 결과가 옵니다. 필요한 scope:
 *   read:graph:project:jira, read:graph:issue:jira, read:graph:team:atlassian, read:graph:user:atlassian
 * - Rovo action 안에서는 "User is not permitted" 오류 보고가 있어 프로젝트 페이지 리졸버에서만 부릅니다.
 * - 쿼리 이름·필드는 이 파일에만 둡니다. Preview 라 바뀌면 여기만 고칩니다.
 */

export const PAGE_SIZE = 25;
export const MAX_MEMBERS = 5;
/** 팀원까지 읽는 팀 수 (팀마다 팀원·담당 수 조회가 붙어 호출이 늘어납니다) */
export const MAX_TEAMS = 3;

export const SPACE_WORK_ITEMS_QUERY = `
query hdmiDemo_spaceWorkItems($spaceAri: ID!) {
  jiraSpaceWorkItems(spaceAri: $spaceAri, first: ${PAGE_SIZE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl status { name } } } }
  }
}`;

export const SPACE_TEAMS_QUERY = `
query hdmiDemo_spaceTeams($spaceAri: ID!) {
  atlassianTeamsBySpace(spaceAri: $spaceAri, first: ${PAGE_SIZE}) {
    edges { node { __typename ... on AtlassianTeam { id displayName description profileUrl } } }
  }
}`;

export const TEAM_MEMBERS_QUERY = `
query hdmiDemo_teamMembers($teamAri: ID!) {
  atlassianTeamMembers(teamAri: $teamAri, first: ${PAGE_SIZE}) {
    edges { node { __typename ... on AtlassianUser { id accountId name } } }
  }
}`;

export const ASSIGNED_WORK_QUERY = `
query hdmiDemo_assignedWork($userId: ID!) {
  atlassianUserAssignedJiraWorkItems(userId: $userId, first: ${PAGE_SIZE}) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl status { name } } } }
  }
}`;

export const toUserAri = (accountId) => `ari:cloud:identity::user/${accountId}`;
/** Jira 프로젝트(Teamwork Graph 의 JiraSpace) ARI */
export const toSpaceAri = (cloudId, projectId) => `ari:cloud:jira:${cloudId}:project/${projectId}`;

const nodesOf = (body, field, typename) =>
  (body?.data?.[field]?.edges ?? [])
    .map((edge) => edge?.node)
    .filter((node) => node && (!node.__typename || node.__typename === typename));

export const toWorkItems = (body, field) =>
  nodesOf(body, field, 'JiraWorkItem').map((node) => ({
    key: node.key ?? null,
    summary: node.summary ?? '(no title)',
    url: node.webUrl ?? null,
    status: node.status?.name ?? null,
  }));

export const toTeams = (body) =>
  nodesOf(body, 'atlassianTeamsBySpace', 'AtlassianTeam').map((node) => ({
    id: node.id,
    name: node.displayName ?? '(unnamed team)',
    description: node.description ?? null,
    url: node.profileUrl ?? null,
  }));

export const toMembers = (body) =>
  nodesOf(body, 'atlassianTeamMembers', 'AtlassianUser').map((node) => ({
    accountId: node.accountId ?? null,
    name: node.name ?? '(no name)',
  }));

const queryName = (query) => query.match(/query\s+(\w+)/)?.[1] ?? 'query';

/**
 * GraphQL 호출 하나. 실패는 throw 하지 않고 { error } 로 돌려줍니다.
 * 오류와 부분 오류(데이터와 함께 온 errors)는 `forge logs` 에서 볼 수 있게 남깁니다.
 */
export async function queryGraph(query, variables) {
  const name = queryName(query);
  try {
    const response = await api.asUser().requestTeamworkGraph(query, variables);
    if (!response.ok) {
      const error = `Teamwork Graph error (HTTP ${response.status})`;
      console.warn(`[teamworkGraph] ${name}: ${error}`);
      return { error };
    }
    const body = await response.json();
    const messages = (body.errors ?? []).map((e) => e.message);
    if (messages.length && !body.data) {
      console.warn(`[teamworkGraph] ${name}: ${messages.join('; ')}`);
      return { error: messages.join('; ') };
    }
    if (messages.length)
      console.warn(`[teamworkGraph] ${name} (partial errors): ${messages.join('; ')}`);
    return { body, warnings: messages };
  } catch (err) {
    const error = `Teamwork Graph call failed (${err.message})`;
    console.warn(`[teamworkGraph] ${name}: ${error}`);
    return { error };
  }
}

/** 사람마다 이미 맡고 있는 HDMI 티켓 수 */
async function hdmiLoad(accountId) {
  if (!accountId) return null;
  const { body, error } = await queryGraph(ASSIGNED_WORK_QUERY, { userId: toUserAri(accountId) });
  if (error) return null;
  return toWorkItems(body, 'atlassianUserAssignedJiraWorkItems').filter((i) =>
    i.summary.startsWith('[HDMI]'),
  ).length;
}

/**
 * 판정 게이트용 팀 맥락: 프로젝트의 최근 작업 항목(최대 25건), 연결된 팀, 팀(최대 3개)별 팀원과 HDMI 담당 수.
 * @returns {Promise<{ items, teams, error? }>} items 가 null 이면 작업 항목 조회 자체가 실패한 것입니다.
 */
export async function getTeamContext({ cloudId, projectId, includeItems = true }) {
  if (!cloudId || !projectId)
    return {
      items: null,
      teams: [],
      error: 'No site or project info, so Teamwork Graph was skipped.',
    };
  const spaceAri = toSpaceAri(cloudId, projectId);

  const [work, teamsResult] = await Promise.all([
    includeItems ? queryGraph(SPACE_WORK_ITEMS_QUERY, { spaceAri }) : { body: null },
    queryGraph(SPACE_TEAMS_QUERY, { spaceAri }),
  ]);

  const items = work.error || !includeItems ? null : toWorkItems(work.body, 'jiraSpaceWorkItems');
  const teams = teamsResult.error ? [] : toTeams(teamsResult.body);

  await Promise.all(
    teams.slice(0, MAX_TEAMS).map(async (team) => {
      const membersResult = await queryGraph(TEAM_MEMBERS_QUERY, { teamAri: team.id });
      const members = membersResult.error
        ? []
        : toMembers(membersResult.body).slice(0, MAX_MEMBERS);
      const loads = await Promise.all(members.map((m) => hdmiLoad(m.accountId)));
      team.members = members.map((m, i) => ({
        accountId: m.accountId,
        name: m.name,
        hdmiLoad: loads[i],
      }));
    }),
  );

  const warnings = [...(work.warnings ?? []), ...(teamsResult.warnings ?? [])];
  console.info(
    `[teamworkGraph] work items ${items === null ? 'failed' : items.length}, teams ${teams.length}${warnings.length ? `, partial errors ${warnings.length}` : ''}`,
  );
  return {
    items,
    teams,
    error: work.error ?? teamsResult.error ?? (warnings.length ? warnings.join('; ') : undefined),
  };
}
