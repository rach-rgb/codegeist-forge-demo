import api from '@forge/api';

/**
 * Teamwork Graph curated queries (Preview). Adds team context to the decision gate.
 *
 * - New apps cannot use raw cypherQuery, so only curated fields are used. Every field takes first ≤ 25.
 * - Always called with the user's permissions (asUser); results are filtered by what the viewer can see.
 * - A missing scope returns an empty result without an error. Required scopes:
 *   read:graph:project:jira, read:graph:issue:jira, read:graph:team:atlassian, read:graph:user:atlassian
 * - "User is not permitted" errors have been reported inside Rovo actions, so this is only called from the project page resolver.
 * - Query names and fields live only in this file. The API is in Preview, so if it changes only this file changes.
 */

export const PAGE_SIZE = 25;
export const MAX_MEMBERS = 5;
/** How many teams also load their members (each team adds member and workload queries) */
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
/** ARI of a Jira project (a JiraSpace in Teamwork Graph) */
export const toSpaceAri = (cloudId, projectId) => `ari:cloud:jira:${cloudId}:project/${projectId}`;

const nodesOf = (body, field, typename) =>
  (body?.data?.[field]?.edges ?? [])
    .map((edge) => edge?.node)
    .filter((node) => node && (!node.__typename || node.__typename === typename));

export const toWorkItems = (body, field) =>
  nodesOf(body, field, 'JiraWorkItem').map((node) => ({
    key: node.key ?? null,
    summary: node.summary ?? '(no summary)',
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
 * One GraphQL call. Failures are returned as { error } instead of thrown.
 * Errors and partial errors (errors that came with data) are logged so they show up in `forge logs`.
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
    if (messages.length) console.warn(`[teamworkGraph] ${name} (partial error): ${messages.join('; ')}`);
    return { body, warnings: messages };
  } catch (err) {
    const error = `Teamwork Graph call failed (${err.message})`;
    console.warn(`[teamworkGraph] ${name}: ${error}`);
    return { error };
  }
}

/** Number of HDMI tickets each person already owns */
async function hdmiLoad(accountId) {
  if (!accountId) return null;
  const { body, error } = await queryGraph(ASSIGNED_WORK_QUERY, { userId: toUserAri(accountId) });
  if (error) return null;
  return toWorkItems(body, 'atlassianUserAssignedJiraWorkItems').filter((i) => i.summary.startsWith('[HDMI]')).length;
}

/**
 * Team context for the decision gate: the project's recent work items (up to 25), linked teams, and members and HDMI workload per team (up to 3 teams).
 * @returns {Promise<{ items, teams, error? }>} items is null when the work item query itself failed.
 */
export async function getTeamContext({ cloudId, projectId, includeItems = true }) {
  if (!cloudId || !projectId) return { items: null, teams: [], error: 'No site or project info, so Teamwork Graph was skipped.' };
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
      const members = membersResult.error ? [] : toMembers(membersResult.body).slice(0, MAX_MEMBERS);
      const loads = await Promise.all(members.map((m) => hdmiLoad(m.accountId)));
      team.members = members.map((m, i) => ({ accountId: m.accountId, name: m.name, hdmiLoad: loads[i] }));
    })
  );

  const warnings = [...(work.warnings ?? []), ...(teamsResult.warnings ?? [])];
  console.info(
    `[teamworkGraph] work items ${items === null ? 'failed' : items.length}, teams ${teams.length}${warnings.length ? `, partial errors ${warnings.length}` : ''}`
  );
  return { items, teams, error: work.error ?? teamsResult.error ?? (warnings.length ? warnings.join('; ') : undefined) };
}
