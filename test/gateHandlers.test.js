import { addEvidence, getDecision, recordOutcome } from '../src/resolvers/handlers';
import { sampleText } from '../src/data/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph, fetch } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const graph = (data) => ok({ data });
const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });

const demoLog = sampleText('frl-fallback');
const normalLog = sampleText('normal');
const prefix = '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure';
const projectContext = {
  context: {
    cloudId: 'c1',
    accountId: 'acc-1',
    extension: { project: { key: 'NQ', id: '10001' } },
  },
};
const issueContext = { context: { accountId: 'acc-1', extension: { issue: { key: 'NQ-7' } } } };

const twgRoutes = (handlers) =>
  requestTeamworkGraph.mockImplementation(async (query) => {
    const name = query.match(/hdmiDemo_(\w+)/)[1];
    return handlers[name] ? handlers[name]() : graph({});
  });

/**
 * JQL 검색을 내용으로 나눠 답합니다: 해결 이력(statusCategory = Done) / 중복 후보(열린 이슈) / 그 밖의 호출.
 * 해결 이력 검색과 Teamwork Graph 가 병렬로 돌아 호출 순서에 기대지 않습니다.
 */
const jiraRoutes = ({
  history = ok({ issues: [] }),
  open = ok({ issues: [] }),
  comments = {},
} = {}) =>
  requestJira.mockImplementation(async (path, options) => {
    if (path === '/rest/api/3/search/jql') {
      const { jql } = JSON.parse(options.body);
      return jql.includes('statusCategory = Done') ? history : open;
    }
    const comment = path.match(/^\/rest\/api\/3\/issue\/([^/]+)\/comment/);
    if (comment)
      return ok({ comments: comments[comment[1]] ? [{ body: comments[comment[1]] }] : [] });
    if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
    return ok({});
  });
const searchCalls = (match) =>
  requestJira.mock.calls.filter(
    ([path, o]) => path === '/rest/api/3/search/jql' && JSON.parse(o.body).jql.includes(match),
  );

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.TYPESAFE_API_KEY;
  requestJira.mockResolvedValue(ok({}));
});

describe('getDecision', () => {
  it('프로젝트 컨텍스트·로그가 없으면 오류', async () => {
    expect((await getDecision({ payload: { text: demoLog }, context: {} })).error).toMatch(
      'Could not find the project',
    );
    expect((await getDecision({ payload: { text: ' ' }, ...projectContext })).error).toMatch(
      'Paste a log',
    );
  });

  it('정상 로그는 팀 맥락·Jev 없이 normal', async () => {
    const { gate } = await getDecision({ payload: { text: normalLog }, ...projectContext });
    expect(gate.recommendation.decision).toBe('normal');
    expect(gate.judge.provider).toBe('skipped');
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });

  it('Teamwork Graph 에서 같은 단계 티켓을 찾으면 근거 추가를 추천하고, Jev 는 건너뛴다', async () => {
    twgRoutes({
      spaceWorkItems: () =>
        graph({
          jiraSpaceWorkItems: edges([
            {
              __typename: 'JiraWorkItem',
              key: 'NQ-7',
              summary: `${prefix} (HDMI1, 4K120)`,
              webUrl: 'u7',
              status: { name: 'In Progress' },
            },
            {
              __typename: 'JiraWorkItem',
              key: 'NQ-3',
              summary: `${prefix} (HDMI1, 4K120)`,
              webUrl: 'u3',
              status: { name: 'Done' },
            },
            { __typename: 'JiraWorkItem', key: 'NQ-4', summary: 'unrelated', webUrl: 'u4' },
          ]),
        }),
      spaceTeams: () =>
        graph({
          atlassianTeamsBySpace: edges([
            { __typename: 'AtlassianTeam', id: 'team-1', displayName: 'Display' },
          ]),
        }),
      teamMembers: () => graph({ atlassianTeamMembers: edges([]) }),
    });

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates.source).toBe('twg');
    expect(gate.duplicates.items.map((i) => i.key)).toEqual(['NQ-7']);
    expect(gate.recommendation).toMatchObject({
      decision: 'add',
      duplicateKey: 'NQ-7',
      teamId: 'team-1',
    });
    expect(gate.judge).toMatchObject({ provider: 'none', status: 'off' });
    expect(gate.teams[0].name).toBe('Display');
    expect(fetch).not.toHaveBeenCalled();
    // Jira 는 해결 이력 검색만 (중복 후보 JQL 폴백은 부르지 않음)
    expect(searchCalls('statusCategory != Done')).toHaveLength(0);
  });

  it('Teamwork Graph 가 실패하면 JQL 로 중복 후보를 찾는다', async () => {
    requestTeamworkGraph.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    jiraRoutes();

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates.source).toBe('jql');
    expect(gate.duplicates.note).toMatch('Teamwork Graph is unavailable');
    expect(gate.recommendation.decision).toBe('new');
    expect(gate.teams).toEqual([]);
    const [[, options]] = searchCalls('statusCategory != Done');
    expect(JSON.parse(options.body).jql).toBe(
      'project = "NQ" AND labels = "stage-link" AND labels = "rule-r4" AND statusCategory != Done ORDER BY updated DESC',
    );
  });

  it('Teamwork Graph 최근 항목에 일치가 없으면 JQL 로 다시 찾고, 찾은 티켓에 링크를 붙인다', async () => {
    twgRoutes({
      spaceWorkItems: () =>
        graph({
          jiraSpaceWorkItems: edges([
            { __typename: 'JiraWorkItem', key: 'NQ-4', summary: 'unrelated', webUrl: 'u4' },
          ]),
        }),
    });
    jiraRoutes({
      open: ok({
        issues: [
          {
            key: 'NQ-12',
            fields: { summary: `${prefix} (HDMI1, 4K120)`, status: { name: 'To Do' } },
          },
        ],
      }),
    });

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates.source).toBe('jql');
    expect(gate.duplicates.note).toMatch('No match among the 25 most recently updated items');
    expect(gate.duplicates.items).toEqual([
      {
        key: 'NQ-12',
        summary: `${prefix} (HDMI1, 4K120)`,
        status: 'To Do',
        url: 'https://x.atlassian.net/browse/NQ-12',
      },
    ]);
    expect(gate.recommendation).toMatchObject({ decision: 'add', duplicateKey: 'NQ-12' });
  });

  it('JQL 도 실패하면 중복 후보 없이 진행한다', async () => {
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes({
      open: { ok: false, status: 400, json: async () => ({ errorMessages: ['bad jql'] }) },
    });
    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates).toMatchObject({ source: null, items: [] });
    expect(gate.duplicates.note).toMatch('bad jql');
    expect(gate.recommendation.decision).toBe('new');
  });

  it('TYPESAFE_API_KEY 가 있으면 Jev 답 중 확신도 높은 것을 반영한다', async () => {
    process.env.TYPESAFE_API_KEY = 'secret';
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes();
    fetch.mockResolvedValue(
      ok({
        model: 'jev-1.13.0',
        answers: {
          decision: {
            type: 'choice',
            probabilities: { new: 0.1, add: 0.0, hold: 0.9 },
            confidence: 0.9,
          },
          severity: { type: 'score', probabilities: { High: 0.6, Medium: 0.4 }, confidence: 0.6 },
          evidence_sufficient: { type: 'noul', noul: 0.3 },
        },
      }),
    );

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.judge).toMatchObject({ provider: 'jev', status: 'ok', model: 'jev-1.13.0' });
    expect(gate.recommendation).toMatchObject({ decision: 'hold', priority: 'Medium' });
    expect(gate.recommendation.source.decision).toBe('jev');
    expect(gate.recommendation.lowConfidence).toEqual(['severity']);
  });

  it('Jev 를 켰는데 egress 가 막히면 규칙 기준으로 진행한다', async () => {
    process.env.TYPESAFE_API_KEY = 'secret';
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes();
    fetch.mockRejectedValue(
      new Error('URL not included in the external fetch backend permissions'),
    );

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.judge.status).toBe('error');
    expect(gate.judge.error).toMatch('Jev call failed');
    expect(gate.recommendation).toMatchObject({ decision: 'new' });
    expect(gate.recommendation.source.decision).toBe('rule');
  });
});

describe('getDecision 해결 이력', () => {
  const resolved = (key, labels, accountId, name) => ({
    key,
    fields: {
      summary: `${prefix} ${key}`,
      labels,
      assignee: accountId ? { accountId, displayName: name } : null,
      resolutiondate: '2026-11-01T00:00:00.000+0900',
    },
  });

  it('같은 단계의 해결된 티켓을 같은 규칙 먼저 보여주고, 해결자가 있는 팀을 담당 팀으로 추천한다', async () => {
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
        const members =
          variables.teamAri === 'team-link'
            ? [{ accountId: 'a', name: 'Ann' }]
            : [{ accountId: 'c', name: 'Cho' }];
        return graph({
          atlassianTeamMembers: edges(members.map((m) => ({ __typename: 'AtlassianUser', ...m }))),
        });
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
      comments: {
        'NQ-1': {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Action: firmware 1.09' }] },
          ],
        },
      },
    });

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.history.items.map((i) => i.key)).toEqual(['NQ-1', 'NQ-2', 'NQ-3']);
    expect(gate.history.items[0]).toMatchObject({
      sameRule: true,
      note: 'Action: firmware 1.09',
      url: 'https://x.atlassian.net/browse/NQ-1',
    });
    expect(gate.history.resolvers).toEqual([{ accountId: 'a', name: 'Ann', count: 2 }]);
    expect(gate.teams.map((t) => t.id)).toEqual(['team-link', 'team-fw']);
    expect(gate.teams[0].members[0]).toMatchObject({ name: 'Ann', solved: 2 });
    expect(gate.recommendation.teamId).toBe('team-link');
    const [[, options]] = searchCalls('statusCategory = Done');
    expect(JSON.parse(options.body).jql).toBe(
      'project = "NQ" AND labels = "stage-link" AND statusCategory = Done ORDER BY resolutiondate DESC',
    );
  });

  it('해결 이력 검색이 실패해도 판정 게이트는 계속한다', async () => {
    requestTeamworkGraph.mockResolvedValue(graph({}));
    jiraRoutes({
      history: { ok: false, status: 400, json: async () => ({ errorMessages: ['no'] }) },
    });
    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.history.items).toEqual([]);
    expect(gate.history.note).toMatch('no');
    expect(gate.recommendation.decision).toBe('new');
  });
});

describe('addEvidence', () => {
  it('다른 프로젝트나 이상한 키는 거절한다', async () => {
    expect(
      (await addEvidence({ payload: { text: demoLog, issueKey: 'XY-1' }, ...projectContext }))
        .error,
    ).toMatch('NQ');
    expect(
      (await addEvidence({ payload: { text: demoLog, issueKey: 'NQ-1/../x' }, ...projectContext }))
        .error,
    ).toMatch('NQ');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('정상 로그면 쓰지 않는다', async () => {
    expect(
      (await addEvidence({ payload: { text: normalLog, issueKey: 'NQ-7' }, ...projectContext }))
        .error,
    ).toMatch('No problem was found');
  });

  const notFound = { ok: false, status: 404, json: async () => ({}) };
  const verdictPath = '/rest/api/3/issue/NQ-7/properties/hdmi-verdict';
  const analysisPath = '/rest/api/3/issue/NQ-7/properties/hdmi-analysis';
  /** 경로로 답합니다. stored: 이미 저장된 분석 값 (없으면 404), comment: 코멘트 응답 */
  const evidenceRoutes = ({ stored = null, comment = ok({ id: '100' }, 201) } = {}) =>
    requestJira.mockImplementation(async (path, options) => {
      if (path === verdictPath && !options?.method)
        return ok({
          value: { version: 1, records: [{ at: 't0', decision: 'new' }], outcomes: [] },
        });
      if (path === analysisPath && !options?.method)
        return stored ? ok({ value: stored }) : notFound;
      if (path === '/rest/api/3/issue/NQ-7/comment') return comment;
      if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({});
    });
  const writesTo = (path) =>
    requestJira.mock.calls.filter(([p, o]) => p === path && o?.method === 'PUT');

  it('코멘트를 달고 판정 기록을 덧붙인다', async () => {
    evidenceRoutes({ stored: { version: 3, verdict: 'issue' } });

    const result = await addEvidence({
      payload: { text: demoLog, issueKey: 'nq-7', gate: { recommended: 'add', provider: 'none' } },
      ...projectContext,
    });
    expect(result).toEqual({
      key: 'NQ-7',
      url: 'https://x.atlassian.net/browse/NQ-7',
      reproCount: 2,
      warnings: [],
    });

    const [[, commentOptions]] = requestJira.mock.calls.filter(
      ([p]) => p === '/rest/api/3/issue/NQ-7/comment',
    );
    const comment = JSON.stringify(JSON.parse(commentOptions.body).body);
    expect(comment).toMatch('evidence #2');
    expect(comment).toMatch('Bandwidth and cable assessment');

    const [[, propOptions]] = writesTo(verdictPath);
    const verdict = JSON.parse(propOptions.body);
    expect(verdict.records.map((r) => r.decision)).toEqual(['new', 'add']);
    expect(verdict.records[1]).toMatchObject({ followedRecommendation: true, actor: 'acc-1' });
    // 원래 분석이 있으면 덮어쓰지 않는다
    expect(writesTo(analysisPath)).toHaveLength(0);
  });

  it('분석이 없는 티켓(데모 이력)이면 이번 분석을 저장하고, 샘플 로그면 Simulated 로 표시한다', async () => {
    evidenceRoutes();
    const withPicks = demoLog.replace(/^# .*$/m, (line) => `${line} cable="Generic"`);

    const result = await addEvidence({
      payload: { text: withPicks, issueKey: 'NQ-7' },
      ...projectContext,
    });
    expect(result.warnings).toEqual([]);
    const [[, options]] = writesTo(analysisPath);
    const stored = JSON.parse(options.body);
    expect(stored).toMatchObject({
      verdict: 'issue',
      sample: { id: 'frl-fallback' },
      log: withPicks,
    });
  });

  it('직접 붙여넣은 로그면 Simulated 표시 없이 저장한다', async () => {
    evidenceRoutes();
    const ownLog = demoLog.replace('09:14:02.120', '09:14:02.121');
    await addEvidence({ payload: { text: ownLog, issueKey: 'NQ-7' }, ...projectContext });
    const [[, options]] = writesTo(analysisPath);
    expect(JSON.parse(options.body).sample).toBeUndefined();
  });

  it('코멘트가 실패하면 기록하지 않는다', async () => {
    evidenceRoutes({
      comment: { ok: false, status: 403, json: async () => ({ errorMessages: ['no permission'] }) },
    });
    const result = await addEvidence({
      payload: { text: demoLog, issueKey: 'NQ-7' },
      ...projectContext,
    });
    expect(result.error).toMatch('no permission');
    expect(writesTo(verdictPath)).toHaveLength(0);
    expect(writesTo(analysisPath)).toHaveLength(0);
  });
});

describe('recordOutcome', () => {
  it('모르는 결과는 거절', async () => {
    expect((await recordOutcome({ payload: { outcome: 'maybe' }, ...issueContext })).error).toMatch(
      'reproduction outcome',
    );
    expect((await recordOutcome({ payload: { outcome: 'confirmed' }, context: {} })).error).toMatch(
      'issue context',
    );
  });

  it('결과를 덧붙이고 코멘트를 단다', async () => {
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
