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
  it('ARI 형식', () => {
    expect(toSpaceAri('c1', '10001')).toBe('ari:cloud:jira:c1:project/10001');
    expect(toUserAri('u1')).toBe('ari:cloud:identity::user/u1');
  });

  it('작업 항목, 팀, 첫 팀의 팀원과 HDMI 담당 수를 모은다', async () => {
    route({
      spaceWorkItems: ({ spaceAri }) => {
        expect(spaceAri).toBe('ari:cloud:jira:c1:project/10001');
        return ok({
          jiraSpaceWorkItems: edges([
            {
              __typename: 'JiraWorkItem',
              key: 'NQ-1',
              summary: '[HDMI] a',
              webUrl: 'u',
              status: { name: 'To Do' },
            },
          ]),
        });
      },
      spaceTeams: () =>
        ok({
          atlassianTeamsBySpace: edges([
            { __typename: 'AtlassianTeam', id: 'team-1', displayName: 'Display' },
          ]),
        }),
      teamMembers: ({ teamAri }) => {
        expect(teamAri).toBe('team-1');
        return ok({
          atlassianTeamMembers: edges([
            { __typename: 'AtlassianUser', accountId: 'u1', name: 'Kim' },
          ]),
        });
      },
      assignedWork: () =>
        ok({
          atlassianUserAssignedJiraWorkItems: edges([
            { __typename: 'JiraWorkItem', key: 'NQ-1', summary: '[HDMI R4] a' },
            { __typename: 'JiraWorkItem', key: 'NQ-2', summary: 'other' },
            // 원인 노드는 사례가 아니므로 세지 않음
            { __typename: 'JiraWorkItem', key: 'NQ-3', summary: '[HDMI cause] cable' },
          ]),
        }),
    });

    const result = await getTeamContext({ cloudId: 'c1', projectId: '10001' });
    expect(result.items).toEqual([{ key: 'NQ-1', summary: '[HDMI] a', url: 'u', status: 'To Do' }]);
    expect(requestTeamworkGraph.mock.calls.find(([q]) => q.includes('spaceWorkItems'))[1]).toEqual({
      spaceAri: 'ari:cloud:jira:c1:project/10001',
      after: null,
    });
    expect(result.teams[0]).toMatchObject({
      id: 'team-1',
      name: 'Display',
      members: [{ name: 'Kim', hdmiLoad: 1 }],
    });
    expect(result.error).toBeUndefined();
  });

  it('실패하면 items 는 null, 팀은 빈 목록', async () => {
    requestTeamworkGraph.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result).toMatchObject({
      items: null,
      teams: [],
      error: 'Teamwork Graph error (HTTP 403)',
    });
  });

  it('GraphQL 오류·예외도 error 로', async () => {
    requestTeamworkGraph
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errors: [{ message: 'bad field' }] }),
      })
      .mockRejectedValueOnce(new Error('boom'));
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result.items).toBeNull();
    expect(result.error).toBe('bad field');
  });

  it('데이터와 함께 온 부분 오류는 결과를 쓰고 error 와 로그에 남긴다', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'info').mockImplementation(() => {});
    route({
      spaceWorkItems: () => ({
        ok: true,
        json: async () => ({
          data: { jiraSpaceWorkItems: edges([]) },
          errors: [{ message: 'Cannot query field "x"' }],
        }),
      }),
      spaceTeams: () => ok({ atlassianTeamsBySpace: edges([]) }),
    });
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result).toMatchObject({ items: [], teams: [], error: 'Cannot query field "x"' });
    expect(warn.mock.calls[0][0]).toMatch('hdmiDemo_spaceWorkItems (partial errors)');
  });

  it('다음 페이지가 있으면 커서로 이어 읽고, 4페이지에서 멈춘다', async () => {
    const afters = [];
    route({
      spaceWorkItems: ({ after }) => {
        afters.push(after);
        const page = afters.length;
        return ok({
          jiraSpaceWorkItems: {
            edges: [
              {
                node: {
                  __typename: 'JiraWorkItem',
                  key: `NQ-${page}`,
                  summary: `[HDMI R4] ${page}`,
                },
              },
            ],
            pageInfo: { hasNextPage: true, endCursor: `c${page}` },
          },
        });
      },
      spaceTeams: () => ok({ atlassianTeamsBySpace: edges([]) }),
    });
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(afters).toEqual([null, 'c1', 'c2', 'c3']);
    expect(result.items.map((i) => i.key)).toEqual(['NQ-1', 'NQ-2', 'NQ-3', 'NQ-4']);
  });

  it('뒤 페이지가 실패하면 읽은 데까지 쓰고 오류로 남긴다', async () => {
    let calls = 0;
    route({
      spaceWorkItems: () => {
        calls += 1;
        if (calls === 2) return { ok: false, status: 500, json: async () => ({}) };
        return ok({
          jiraSpaceWorkItems: {
            edges: [{ node: { __typename: 'JiraWorkItem', key: 'NQ-1', summary: 'a' } }],
            pageInfo: { hasNextPage: true, endCursor: 'c1' },
          },
        });
      },
      spaceTeams: () => ok({ atlassianTeamsBySpace: edges([]) }),
    });
    const result = await getTeamContext({ cloudId: 'c1', projectId: '1' });
    expect(result.items.map((i) => i.key)).toEqual(['NQ-1']);
    expect(result.error).toBe('Teamwork Graph error (HTTP 500)');
  });

  it('사이트 정보가 없으면 부르지 않는다', async () => {
    const result = await getTeamContext({});
    expect(result.items).toBeNull();
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });
});
