import { addEvidence, getDecision, recordOutcome } from '../src/resolvers/handlers';
import { SAMPLES } from '../src/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph, fetch } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const graph = (data) => ok({ data });
const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });

const demoLog = SAMPLES.find((s) => s.id === 'frl-fallback').text;
const normalLog = SAMPLES.find((s) => s.id === 'normal').text;
const prefix = '[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure';
const projectContext = {
  context: { cloudId: 'c1', accountId: 'acc-1', extension: { project: { key: 'NQ', id: '10001' } } },
};
const issueContext = { context: { accountId: 'acc-1', extension: { issue: { key: 'NQ-7' } } } };

const twgRoutes = (handlers) =>
  requestTeamworkGraph.mockImplementation(async (query) => {
    const name = query.match(/hdmiDemo_(\w+)/)[1];
    return handlers[name] ? handlers[name]() : graph({});
  });

/**
 * Answers JQL searches by their content: resolution history (statusCategory = Done) / duplicate candidates (open issues) / other calls.
 * The history search and Teamwork Graph run in parallel, so this does not rely on call order.
 */
const jiraRoutes = ({ history = ok({ issues: [] }), open = ok({ issues: [] }), comments = {} } = {}) =>
  requestJira.mockImplementation(async (path, options) => {
    if (path === '/rest/api/3/search/jql') {
      const { jql } = JSON.parse(options.body);
      return jql.includes('statusCategory = Done') ? history : open;
    }
    const comment = path.match(/^\/rest\/api\/3\/issue\/([^/]+)\/comment/);
    if (comment) return ok({ comments: comments[comment[1]] ? [{ body: comments[comment[1]] }] : [] });
    if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
    return ok({});
  });
const searchCalls = (match) =>
  requestJira.mock.calls.filter(([path, o]) => path === '/rest/api/3/search/jql' && JSON.parse(o.body).jql.includes(match));

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.TYPESAFE_API_KEY;
  requestJira.mockResolvedValue(ok({}));
});

describe('getDecision', () => {
  it('errors without a project context or a log', async () => {
    expect((await getDecision({ payload: { text: demoLog }, context: {} })).error).toMatch('Could not find the project');
    expect((await getDecision({ payload: { text: ' ' }, ...projectContext })).error).toMatch('Paste a log');
  });

  it('normal log is normal without team context or Jev', async () => {
    const { gate } = await getDecision({ payload: { text: normalLog }, ...projectContext });
    expect(gate.recommendation.decision).toBe('normal');
    expect(gate.judge.provider).toBe('skipped');
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });

  it('recommends add evidence when Teamwork Graph finds a same-stage ticket, and skips Jev', async () => {
    twgRoutes({
      spaceWorkItems: () =>
        graph({
          jiraSpaceWorkItems: edges([
            { __typename: 'JiraWorkItem', key: 'NQ-7', summary: `${prefix} (HDMI1, 4K120)`, webUrl: 'u7', status: { name: 'In Progress' } },
            { __typename: 'JiraWorkItem', key: 'NQ-3', summary: `${prefix} (HDMI1, 4K120)`, webUrl: 'u3', status: { name: 'Done' } },
            { __typename: 'JiraWorkItem', key: 'NQ-4', summary: 'unrelated', webUrl: 'u4' },
          ]),
        }),
      spaceTeams: () => graph({ atlassianTeamsBySpace: edges([{ __typename: 'AtlassianTeam', id: 'team-1', displayName: 'Display' }]) }),
      teamMembers: () => graph({ atlassianTeamMembers: edges([]) }),
    });

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates.source).toBe('twg');
    expect(gate.duplicates.items.map((i) => i.key)).toEqual(['NQ-7']);
    expect(gate.recommendation).toMatchObject({ decision: 'add', duplicateKey: 'NQ-7', teamId: 'team-1' });
    expect(gate.judge).toMatchObject({ provider: 'none', status: 'off' });
    expect(gate.teams[0].name).toBe('Display');
    expect(fetch).not.toHaveBeenCalled();
    // Jira is only used for the history search (the duplicate JQL fallback is not called)
    expect(searchCalls('statusCategory != Done')).toHaveLength(0);
  });

  it('finds duplicate candidates with JQL when Teamwork Graph fails', async () => {
    requestTeamworkGraph.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    jiraRoutes();

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates.source).toBe('jql');
    expect(gate.duplicates.note).toMatch('Teamwork Graph is unavailable');
    expect(gate.recommendation.decision).toBe('new');
    expect(gate.teams).toEqual([]);
    const [[, options]] = searchCalls('statusCategory != Done');
    expect(JSON.parse(options.body).jql).toBe(
      'project = "NQ" AND labels = "stage-link" AND labels = "rule-r4" AND statusCategory != Done ORDER BY updated DESC'
    );
  });

  it('continues without duplicate candidates when JQL also fails', async () => {
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes({ open: { ok: false, status: 400, json: async () => ({ errorMessages: ['bad jql'] }) } });
    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates).toMatchObject({ source: null, items: [] });
    expect(gate.duplicates.note).toMatch('bad jql');
    expect(gate.recommendation.decision).toBe('new');
  });

  it('applies confident Jev answers when TYPESAFE_API_KEY is set', async () => {
    process.env.TYPESAFE_API_KEY = 'secret';
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes();
    fetch.mockResolvedValue(
      ok({
        model: 'jev-1.13.0',
        answers: {
          decision: { type: 'choice', probabilities: { new: 0.1, add: 0.0, hold: 0.9 }, confidence: 0.9 },
          severity: { type: 'score', probabilities: { High: 0.6, Medium: 0.4 }, confidence: 0.6 },
          evidence_sufficient: { type: 'noul', noul: 0.3 },
        },
      })
    );

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.judge).toMatchObject({ provider: 'jev', status: 'ok', model: 'jev-1.13.0' });
    expect(gate.recommendation).toMatchObject({ decision: 'hold', priority: 'Medium' });
    expect(gate.recommendation.source.decision).toBe('jev');
    expect(gate.recommendation.lowConfidence).toEqual(['severity']);
  });

  it('continues on the rules when Jev is on but egress is blocked', async () => {
    process.env.TYPESAFE_API_KEY = 'secret';
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes();
    fetch.mockRejectedValue(new Error('URL not included in the external fetch backend permissions'));

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.judge.status).toBe('error');
    expect(gate.judge.error).toMatch('Jev call failed');
    expect(gate.recommendation).toMatchObject({ decision: 'new' });
    expect(gate.recommendation.source.decision).toBe('rule');
  });
});

describe('getDecision resolution history', () => {
  const resolved = (key, labels, accountId, name) => ({
    key,
    fields: { summary: `${prefix} ${key}`, labels, assignee: accountId ? { accountId, displayName: name } : null, resolutiondate: '2026-11-01T00:00:00.000+0900' },
  });

  it('shows resolved same-stage tickets with the same rule first, and recommends the team of the resolver', async () => {
    requestTeamworkGraph.mockImplementation(async (query, variables) => {
      const name = query.match(/hdmiDemo_(\w+)/)[1];
      if (name === 'spaceTeams')
        return graph({
          atlassianTeamsBySpace: edges([
            { __typename: 'AtlassianTeam', id: 'team-fw', displayName: 'Display Firmware Team' },
            { __typename: 'AtlassianTeam', id: 'team-link', displayName: 'Display Link Team' },
          ]),
        });
      if (name === 'teamMembers') {
        const members = variables.teamAri === 'team-link' ? [{ accountId: 'a', name: 'Ann' }] : [{ accountId: 'c', name: 'Cho' }];
        return graph({ atlassianTeamMembers: edges(members.map((m) => ({ __typename: 'AtlassianUser', ...m }))) });
      }
      return graph({});
    });
    jiraRoutes({
      history: ok({
        issues: [
          resolved('NQ-3', ['stage-link', 'rule-r3'], 'a', 'Ann'),
          resolved('NQ-1', ['stage-link', 'rule-r4'], 'a', 'Ann'),
          resolved('NQ-2', ['stage-link', 'rule-r4'], null),
        ],
      }),
      comments: { 'NQ-1': { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Action: firmware 1.09' }] }] } },
    });

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.history.items.map((i) => i.key)).toEqual(['NQ-1', 'NQ-2', 'NQ-3']);
    expect(gate.history.items[0]).toMatchObject({ sameRule: true, note: 'Action: firmware 1.09', url: 'https://x.atlassian.net/browse/NQ-1' });
    expect(gate.history.resolvers).toEqual([{ accountId: 'a', name: 'Ann', count: 2 }]);
    expect(gate.teams.map((t) => t.id)).toEqual(['team-link', 'team-fw']);
    expect(gate.teams[0].members[0]).toMatchObject({ name: 'Ann', solved: 2 });
    expect(gate.recommendation.teamId).toBe('team-link');
    const [[, options]] = searchCalls('statusCategory = Done');
    expect(JSON.parse(options.body).jql).toBe(
      'project = "NQ" AND labels = "stage-link" AND statusCategory = Done ORDER BY resolutiondate DESC'
    );
  });

  it('continues the decision gate when the history search fails', async () => {
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes({ history: { ok: false, status: 400, json: async () => ({ errorMessages: ['no'] }) } });
    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.history.items).toEqual([]);
    expect(gate.history.note).toMatch('no');
    expect(gate.recommendation.decision).toBe('new');
  });
});

describe('addEvidence', () => {
  it('rejects other projects and malformed keys', async () => {
    expect((await addEvidence({ payload: { text: demoLog, issueKey: 'XY-1' }, ...projectContext })).error).toMatch('NQ');
    expect((await addEvidence({ payload: { text: demoLog, issueKey: 'NQ-1/../x' }, ...projectContext })).error).toMatch('NQ');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('writes nothing for a normal log', async () => {
    expect((await addEvidence({ payload: { text: normalLog, issueKey: 'NQ-7' }, ...projectContext })).error).toMatch('No problem was found');
  });

  it('comments and appends to the decision record', async () => {
    requestJira
      .mockResolvedValueOnce(ok({ value: { version: 1, records: [{ at: 't0', decision: 'new' }], outcomes: [] } }))
      .mockResolvedValueOnce(ok({ id: '100' }, 201))
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({ baseUrl: 'https://x.atlassian.net' }));

    const result = await addEvidence({
      payload: { text: demoLog, issueKey: 'nq-7', gate: { recommended: 'add', provider: 'none' } },
      ...projectContext,
    });
    expect(result).toEqual({ key: 'NQ-7', url: 'https://x.atlassian.net/browse/NQ-7', reproCount: 2, warnings: [] });

    const [commentPath, commentOptions] = requestJira.mock.calls[1];
    expect(commentPath).toBe('/rest/api/3/issue/NQ-7/comment');
    expect(JSON.stringify(JSON.parse(commentOptions.body).body)).toMatch('evidence #2');

    const [propPath, propOptions] = requestJira.mock.calls[2];
    expect(propPath).toBe('/rest/api/3/issue/NQ-7/properties/hdmi-verdict');
    const verdict = JSON.parse(propOptions.body);
    expect(verdict.records.map((r) => r.decision)).toEqual(['new', 'add']);
    expect(verdict.records[1]).toMatchObject({ followedRecommendation: true, actor: 'acc-1' });
  });

  it('records nothing when the comment fails', async () => {
    requestJira
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ errorMessages: ['no permission'] }) });
    const result = await addEvidence({ payload: { text: demoLog, issueKey: 'NQ-7' }, ...projectContext });
    expect(result.error).toMatch('no permission');
    expect(requestJira).toHaveBeenCalledTimes(2);
  });
});

describe('recordOutcome', () => {
  it('rejects unknown outcomes', async () => {
    expect((await recordOutcome({ payload: { outcome: 'maybe' }, ...issueContext })).error).toMatch('reproduction outcome');
    expect((await recordOutcome({ payload: { outcome: 'confirmed' }, context: {} })).error).toMatch('issue context');
  });

  it('appends the outcome and comments', async () => {
    requestJira
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({ id: '1' }, 201));
    const result = await recordOutcome({ payload: { outcome: 'confirmed' }, ...issueContext });
    expect(result.verdict.outcomes[0]).toMatchObject({ outcome: 'confirmed', actor: 'acc-1' });
    expect(result.warnings).toEqual([]);
    expect(requestJira.mock.calls[2][0]).toBe('/rest/api/3/issue/NQ-7/comment');
  });
});
