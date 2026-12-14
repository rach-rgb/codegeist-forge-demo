import api from '@forge/api';
import { isCaseSummary } from '../core/analysis/ticket';
import {
  TWG_MAX_MEMBERS,
  TWG_MAX_PAGES,
  TWG_MAX_TEAMS,
  TWG_PAGE_SIZE,
} from '../core/constant/gate';

/**
 * Teamwork Graph 큐레이티드 쿼리 (Preview). 판정 게이트에 팀 맥락을 넣습니다.
 *
 * - 새 앱은 raw cypherQuery 를 쓸 수 없어 큐레이티드 필드만 씁니다. 모든 필드는 first ≤ 25 이고,
 *   더 읽을 때는 pageInfo.endCursor 를 after 로 넘깁니다.
 * - 항상 사용자 권한(asUser)으로 호출하고, 결과는 보는 사람 권한으로 걸러집니다.
 * - scope 가 빠지면 오류 없이 빈 결과가 옵니다. 필요한 scope:
 *   read:graph:project:jira, read:graph:issue:jira, read:graph:team:atlassian, read:graph:user:atlassian
 * - Rovo action 안에서는 "User is not permitted" 오류 보고가 있습니다. 판정 게이트는 Rovo 경로에서도 부르되,
 *   실패하면 { error } 로 돌려받아 JQL 로 폴백하고 담당 팀 추천은 비웁니다 (응답의 teamworkGraphError 로 알림).
 * - 쿼리 이름·필드는 이 파일에만 둡니다. Preview 라 바뀌면 여기만 고칩니다.
 */

export const MAX_WORK_ITEMS = TWG_PAGE_SIZE * TWG_MAX_PAGES;

const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';

const SPACE_WORK_ITEMS_QUERY = `
query hdmiDemo_spaceWorkItems($spaceAri: ID!, $after: String) {
  jiraSpaceWorkItems(spaceAri: $spaceAri, first: ${TWG_PAGE_SIZE}, after: $after) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl status { name } } } }
    ${PAGE_INFO}
  }
}`;

const SPACE_TEAMS_QUERY = `
query hdmiDemo_spaceTeams($spaceAri: ID!) {
  atlassianTeamsBySpace(spaceAri: $spaceAri, first: ${TWG_PAGE_SIZE}) {
    edges { node { __typename ... on AtlassianTeam { id displayName description profileUrl } } }
  }
}`;

const TEAM_MEMBERS_QUERY = `
query hdmiDemo_teamMembers($teamAri: ID!) {
  atlassianTeamMembers(teamAri: $teamAri, first: ${TWG_PAGE_SIZE}) {
    edges { node { __typename ... on AtlassianUser { id accountId name } } }
  }
}`;

const ASSIGNED_WORK_QUERY = `
query hdmiDemo_assignedWork($userId: ID!, $after: String) {
  atlassianUserAssignedJiraWorkItems(userId: $userId, first: ${TWG_PAGE_SIZE}, after: $after) {
    edges { node { __typename ... on JiraWorkItem { id key summary webUrl status { name } } } }
    ${PAGE_INFO}
  }
}`;

export const toUserAri = (accountId) => `ari:cloud:identity::user/${accountId}`;
/** Jira 프로젝트(Teamwork Graph 의 JiraSpace) ARI */
export const toSpaceAri = (cloudId, projectId) => `ari:cloud:jira:${cloudId}:project/${projectId}`;

const nodesOf = (body, field, typename) =>
  (body?.data?.[field]?.edges ?? [])
    .map((edge) => edge?.node)
    .filter((node) => node && (!node.__typename || node.__typename === typename));

const toWorkItems = (body, field) =>
  nodesOf(body, field, 'JiraWorkItem').map((node) => ({
    key: node.key ?? null,
    summary: node.summary ?? '(no title)',
    url: node.webUrl ?? null,
    status: node.status?.name ?? null,
  }));

const toTeams = (body) =>
  nodesOf(body, 'atlassianTeamsBySpace', 'AtlassianTeam').map((node) => ({
    id: node.id,
    name: node.displayName ?? '(unnamed team)',
    description: node.description ?? null,
    url: node.profileUrl ?? null,
  }));

const toMembers = (body) =>
  nodesOf(body, 'atlassianTeamMembers', 'AtlassianUser').map((node) => ({
    accountId: node.accountId ?? null,
    name: node.name ?? '(no name)',
  }));

const queryName = (query) => query.match(/query\s+(\w+)/)?.[1] ?? 'query';

/**
 * GraphQL 호출 하나. 실패는 throw 하지 않고 { error } 로 돌려줍니다.
 * 오류와 부분 오류(데이터와 함께 온 errors)는 `forge logs` 에서 볼 수 있게 남깁니다.
 */
async function queryGraph(query, variables) {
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

/**
 * 작업 항목 목록을 커서로 TWG_MAX_PAGES 페이지까지 읽습니다.
 * 첫 페이지가 실패하면 { error }, 뒤 페이지가 실패하면 읽은 데까지 쓰고 warnings 에 남깁니다.
 * @returns {Promise<{ items, warnings } | { error }>}
 */
async function queryWorkItemPages(query, field, variables) {
  const items = [];
  const warnings = [];
  let after = null;
  for (let page = 0; page < TWG_MAX_PAGES; page += 1) {
    const result = await queryGraph(query, { ...variables, after });
    if (result.error) {
      if (page === 0) return { error: result.error };
      warnings.push(result.error);
      break;
    }
    warnings.push(...(result.warnings ?? []));
    items.push(...toWorkItems(result.body, field));
    const pageInfo = result.body?.data?.[field]?.pageInfo;
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor) break;
    after = pageInfo.endCursor;
  }
  return { items, warnings };
}

/** 사람마다 이미 맡고 있는 HDMI 사례 티켓 수 */
async function hdmiLoad(accountId) {
  if (!accountId) return null;
  const result = await queryWorkItemPages(
    ASSIGNED_WORK_QUERY,
    'atlassianUserAssignedJiraWorkItems',
    { userId: toUserAri(accountId) },
  );
  if (result.error) return null;
  return result.items.filter((i) => isCaseSummary(i.summary)).length;
}

/**
 * 판정 게이트용 팀 맥락: 프로젝트의 최근 작업 항목(최대 MAX_WORK_ITEMS 건), 연결된 팀, 팀(최대 TWG_MAX_TEAMS 개)별 팀원과 HDMI 담당 수.
 * includeItems·includeLoad 를 끄면 작업 항목·팀원별 담당 수 조회를 건너뜁니다.
 * @returns {Promise<{ items, teams, error? }>} items 가 null 이면 작업 항목 조회 자체가 실패한 것입니다.
 */
export async function getTeamContext({
  cloudId,
  projectId,
  includeItems = true,
  includeLoad = true,
}) {
  if (!cloudId || !projectId)
    return {
      items: null,
      teams: [],
      error: 'No site or project info, so Teamwork Graph was skipped.',
    };
  const spaceAri = toSpaceAri(cloudId, projectId);

  const [work, teamsResult] = await Promise.all([
    includeItems
      ? queryWorkItemPages(SPACE_WORK_ITEMS_QUERY, 'jiraSpaceWorkItems', { spaceAri })
      : { items: null },
    queryGraph(SPACE_TEAMS_QUERY, { spaceAri }),
  ]);

  const items = work.error || !includeItems ? null : work.items;
  const teams = teamsResult.error ? [] : toTeams(teamsResult.body);

  await Promise.all(
    teams.slice(0, TWG_MAX_TEAMS).map(async (team) => {
      const membersResult = await queryGraph(TEAM_MEMBERS_QUERY, { teamAri: team.id });
      const members = membersResult.error
        ? []
        : toMembers(membersResult.body).slice(0, TWG_MAX_MEMBERS);
      const loads = includeLoad ? await Promise.all(members.map((m) => hdmiLoad(m.accountId))) : [];
      team.members = members.map((m, i) => ({
        accountId: m.accountId,
        name: m.name,
        hdmiLoad: loads[i] ?? null,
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
