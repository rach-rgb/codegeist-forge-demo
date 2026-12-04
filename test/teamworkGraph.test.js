import { getTeamContext, toSpaceAri, toUserAri } from '../src/services/teamworkGraph';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;
const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });

beforeEach(() => {
  jest.resetAllMocks();
  jest.restoreAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'info').mockImplementation(() => {});
});

const route = (handlers) =>
  requestTeamworkGraph.mockImplementation(async (query, vars) => {
    const name = query.match(/hdmiDemo_(\w+)/)[1];
    return handlers[name](vars);
  });

describe('getTeamContext', () => {
  it('ARI format', () => {
    expect(toSpaceAri('c1', '10001')).toBe('ari:cloud:jira:c1:project/10001');
    expect(toUserAri('u1')).toBe('ari:cloud:identity::user/u1');
  });

  it('collects work items, teams, and the first team members with their HDMI workload', async () => {
    route({
      spaceWorkItems: ({ spaceAri }) => {
        expect(spaceAri).toBe('ari:cloud:jira:c1:project/10001');
        return ok({ jiraSpaceWorkItems: edges([{ __typename: 'JiraWorkItem', key: 'NQ-1', summary: '[HDMI] a', webUrl: 'u', status: { name: 'To Do' } }]) });
      },
      spaceTeams: () => ok({ atlassianTeamsBySpace: edges([{ __typename: 'AtlassianTeam', id: 'team-1', displayName: 'Display' }]) }),
      teamMembers: ({ teamAri }) => {
        expect(teamAri).toBe('team-1');
        return ok({ atlassianTeamMembers: edges([{ __typename: 'AtlassianUser', accountId: 'u1', name: 'Kim' }]) });
      },
      assignedWork: () =>
        ok({ atlassianUserAssignedJiraWorkItems: edges([{ __typename: 'JiraWorkItem', key: 'NQ-1', summary: '[HDMI] a' }, { __typename: 'JiraWorkItem', key: 'NQ-2', summary: 'other' }]) }),
    });

    const result = await getTeamContext({ cloudId: 'c1', projectId: '10001' });
    expect(result.items).toEqual([{ key: 'NQ-1', summary: '[HDMI] a', url: 'u', status: 'To Do' }]);
    expect(result.teams[0]).toMatchObject({ id: 'team-1', name: 'Display', members: [{ name: 'Kim', hdmiLoad: 1 }] });
    expect(result.error).toBeUndefined();
  });

  it('items is null and teams is empty on failure', async () => {
    requestTeamworkGraph.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result).toMatchObject({ items: null, teams: [], error: 'Teamwork Graph error (HTTP 403)' });
  });

  it('turns GraphQL errors and exceptions into error', async () => {
    requestTeamworkGraph
      .mockResolvedValueOnce({ ok: true, json: async () => ({ errors: [{ message: 'bad field' }] }) })
      .mockRejectedValueOnce(new Error('boom'));
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result.items).toBeNull();
    expect(result.error).toBe('bad field');
  });

  it('uses the data with partial errors and keeps the errors in error and the log', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'info').mockImplementation(() => {});
    route({
      spaceWorkItems: () => ({ ok: true, json: async () => ({ data: { jiraSpaceWorkItems: edges([]) }, errors: [{ message: 'Cannot query field "x"' }] }) }),
      spaceTeams: () => ok({ atlassianTeamsBySpace: edges([]) }),
    });
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result).toMatchObject({ items: [], teams: [], error: 'Cannot query field "x"' });
    expect(warn.mock.calls[0][0]).toMatch('hdmiDemo_spaceWorkItems (partial error)');
  });

  it('does not call without site info', async () => {
    const result = await getTeamContext({});
    expect(result.items).toBeNull();
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });
});
