import { addEvidence, getDecision, recordOutcome } from '../src/resolvers/handlers';
import { SAMPLES } from '../src/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph, fetch } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const graph = (data) => ok({ data });
const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });

const demoLog = SAMPLES.find((s) => s.id === 'frl-fallback').text;
const normalLog = SAMPLES.find((s) => s.id === 'normal').text;
const prefix = '[HDMI] 링크 (FRL/TMDS): FRL 학습 실패 후 TMDS 폴백';
const projectContext = {
  context: { cloudId: 'c1', accountId: 'acc-1', extension: { project: { key: 'NQ', id: '10001' } } },
};
const issueContext = { context: { accountId: 'acc-1', extension: { issue: { key: 'NQ-7' } } } };

const twgRoutes = (handlers) =>
  requestTeamworkGraph.mockImplementation(async (query) => {
    const name = query.match(/hdmiDemo_(\w+)/)[1];
    return handlers[name] ? handlers[name]() : graph({});
  });

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.TYPESAFE_API_KEY;
  requestJira.mockResolvedValue(ok({}));
});

describe('getDecision', () => {
  it('프로젝트 컨텍스트·로그가 없으면 오류', async () => {
    expect((await getDecision({ payload: { text: demoLog }, context: {} })).error).toMatch('프로젝트 정보');
    expect((await getDecision({ payload: { text: ' ' }, ...projectContext })).error).toMatch('로그를 입력');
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
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('Teamwork Graph 가 실패하면 JQL 로 중복 후보를 찾는다', async () => {
    requestTeamworkGraph.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    requestJira.mockResolvedValueOnce(ok({ issues: [] }));

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates.source).toBe('jql');
    expect(gate.duplicates.note).toMatch('Teamwork Graph 를 쓸 수 없어');
    expect(gate.recommendation.decision).toBe('new');
    expect(gate.teams).toEqual([]);
    const [path, options] = requestJira.mock.calls[0];
    expect(path).toBe('/rest/api/3/search/jql');
    expect(JSON.parse(options.body).jql).toBe(
      'project = "NQ" AND labels = "stage-link" AND labels = "rule-r4" AND statusCategory != Done ORDER BY updated DESC'
    );
  });

  it('JQL 도 실패하면 중복 후보 없이 진행한다', async () => {
    requestTeamworkGraph.mockResolvedValue(graph({}));
    requestJira.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ errorMessages: ['bad jql'] }) });
    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.duplicates).toMatchObject({ source: null, items: [] });
    expect(gate.duplicates.note).toMatch('bad jql');
    expect(gate.recommendation.decision).toBe('new');
  });

  it('TYPESAFE_API_KEY 가 있으면 Jev 답 중 확신도 높은 것을 반영한다', async () => {
    process.env.TYPESAFE_API_KEY = 'secret';
    requestTeamworkGraph.mockResolvedValue(graph({}));
    requestJira.mockResolvedValueOnce(ok({ issues: [] }));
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

  it('Jev 를 켰는데 egress 가 막히면 규칙 기준으로 진행한다', async () => {
    process.env.TYPESAFE_API_KEY = 'secret';
    requestTeamworkGraph.mockResolvedValue(graph({}));
    requestJira.mockResolvedValueOnce(ok({ issues: [] }));
    fetch.mockRejectedValue(new Error('URL not included in the external fetch backend permissions'));

    const { gate } = await getDecision({ payload: { text: demoLog }, ...projectContext });
    expect(gate.judge.status).toBe('error');
    expect(gate.judge.error).toMatch('Jev 호출 실패');
    expect(gate.recommendation).toMatchObject({ decision: 'new' });
    expect(gate.recommendation.source.decision).toBe('rule');
  });
});

describe('addEvidence', () => {
  it('다른 프로젝트나 이상한 키는 거절한다', async () => {
    expect((await addEvidence({ payload: { text: demoLog, issueKey: 'XY-1' }, ...projectContext })).error).toMatch('NQ');
    expect((await addEvidence({ payload: { text: demoLog, issueKey: 'NQ-1/../x' }, ...projectContext })).error).toMatch('NQ');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('정상 로그면 쓰지 않는다', async () => {
    expect((await addEvidence({ payload: { text: normalLog, issueKey: 'NQ-7' }, ...projectContext })).error).toMatch('문제를 찾지 못해');
  });

  it('코멘트를 달고 판정 기록을 덧붙인다', async () => {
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
    expect(JSON.stringify(JSON.parse(commentOptions.body).body)).toMatch('근거 2번째');

    const [propPath, propOptions] = requestJira.mock.calls[2];
    expect(propPath).toBe('/rest/api/3/issue/NQ-7/properties/hdmi-verdict');
    const verdict = JSON.parse(propOptions.body);
    expect(verdict.records.map((r) => r.decision)).toEqual(['new', 'add']);
    expect(verdict.records[1]).toMatchObject({ followedRecommendation: true, actor: 'acc-1' });
  });

  it('코멘트가 실패하면 기록하지 않는다', async () => {
    requestJira
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ errorMessages: ['no permission'] }) });
    const result = await addEvidence({ payload: { text: demoLog, issueKey: 'NQ-7' }, ...projectContext });
    expect(result.error).toMatch('no permission');
    expect(requestJira).toHaveBeenCalledTimes(2);
  });
});

describe('recordOutcome', () => {
  it('모르는 결과는 거절', async () => {
    expect((await recordOutcome({ payload: { outcome: 'maybe' }, ...issueContext })).error).toMatch('재현 결과');
    expect((await recordOutcome({ payload: { outcome: 'confirmed' }, context: {} })).error).toMatch('이슈 컨텍스트');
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
