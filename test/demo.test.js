import { existingSeedKeys, loadDemoHistory } from '../src/demo/loader';
import { matchSeedTeams, planAssignees, seedIssues, SEED_LABEL } from '../src/demo/seed';
import { matchDuplicates } from '../src/core/gate/recommend';
import { analyzeLog as runAnalysis } from '../src/core/analysis';
import { buildSummary } from '../src/core/analysis/ticket';
import { sampleText } from '../src/data/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const graph = (data) => ok({ data });
const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });

describe('데모 이력 데이터', () => {
  it('11건, id 가 겹치지 않고 relates 는 있는 id 만 가리킨다', () => {
    const ids = seedIssues().map((i) => i.id);
    expect(ids).toHaveLength(11);
    expect(new Set(ids).size).toBe(ids.length);
    seedIssues().forEach((i) => i.relates.forEach((r) => expect(ids).toContain(r)));
  });

  it('요약·라벨이 앱이 만드는 티켓 형식과 같다', () => {
    const issue = seedIssues().find((i) => i.id === 'seed-01');
    expect(issue.summary).toBe(
      '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)',
    );
    expect(issue.labels).toEqual([
      'hdmi',
      'display-evidence',
      'stage-link',
      'rule-r4',
      SEED_LABEL,
      'seed-01',
    ]);
    expect(issue.team).toBe('link');
  });

  it('기본 데모 샘플은 열린 데모 이력 하나(seed-05)와 중복으로 잡힌다', () => {
    const analysis = runAnalysis(sampleText('frl-fallback'));
    const open = seedIssues()
      .filter((i) => !i.resolved)
      .map((i) => ({ key: i.id, summary: i.summary }));
    expect(matchDuplicates(analysis, open).map((i) => i.key)).toEqual(['seed-05']);
  });

  it('실패 샘플마다 같은 요약의 데모 이력이 있어 판정 게이트에 보여줄 것이 있다', () => {
    const summaryOf = (id) => buildSummary(runAnalysis(sampleText(id)));
    const seed = (id) => seedIssues().find((i) => i.id === id);
    // 기본 데모: 열린 seed-05 가 정확한 중복(근거 추가), seed-01 은 해결된 선례
    expect(seed('seed-05')).toMatchObject({ summary: summaryOf('frl-fallback'), resolved: false });
    expect(seed('seed-01')).toMatchObject({ summary: summaryOf('frl-fallback'), resolved: true });
    // 블랙스크린: 해결 이력만 있음(케이블 원인) → 새 티켓 + 이력
    expect(seed('seed-03')).toMatchObject({ summary: summaryOf('frl-black'), resolved: true });
    expect(
      seedIssues()
        .filter((i) => i.ruleId === 'R3')
        .every((i) => i.resolved),
    ).toBe(true);
    expect(seed('seed-06')).toMatchObject({ summary: summaryOf('edid-fail'), resolved: true });
    expect(seed('seed-09')).toMatchObject({ summary: summaryOf('hpd-storm'), resolved: true });
  });

  it('소스 측 원인(seed-08)은 소스 팀, 나머지는 단계로 팀을 정한다', () => {
    const seed = (id) => seedIssues().find((i) => i.id === id);
    expect(seed('seed-08')).toMatchObject({ ruleId: 'R6', stage: 'edid', team: 'source' });
    expect(seed('seed-06').team).toBe('firmware');
    expect(seed('seed-11').team).toBe('link');
  });

  it('팀 이름으로 링크·펌웨어·소스 팀을 고르고, 없으면 순서대로', () => {
    const fw = { id: 'f', name: 'Display Firmware Team' };
    const link = { id: 'l', name: 'HDMI Link Squad' };
    const src = { id: 's', name: 'Source Platform Team' };
    expect(matchSeedTeams([fw, link, src])).toEqual({ link, firmware: fw, source: src });
    expect(matchSeedTeams([fw, link])).toEqual({ link, firmware: fw, source: fw });
    const only = { id: 'x', name: 'HDMI Display Squad' };
    expect(matchSeedTeams([only])).toEqual({ link: only, firmware: only, source: only });
    expect(matchSeedTeams([])).toEqual({ link: null, firmware: null, source: null });
  });

  it('담당자는 팀원을 돌아가며, 팀원이 없으면 누른 사람', () => {
    const teams = [
      { id: 'l', name: 'Link', members: [{ accountId: 'a' }, { accountId: 'b' }] },
      { id: 'f', name: 'Firmware', members: [] },
    ];
    const plan = planAssignees(seedIssues(), teams, 'me');
    const linkIssues = seedIssues()
      .filter((i) => i.team === 'link')
      .map((i) => plan[i.id]);
    expect(linkIssues.slice(0, 3)).toEqual(['a', 'b', 'a']);
    seedIssues()
      .filter((i) => i.team === 'firmware')
      .forEach((i) => expect(plan[i.id]).toBe('me'));
  });

  it('existingSeedKeys 는 seed-XX 라벨로 키를 찾는다', () => {
    expect(
      existingSeedKeys([
        { key: 'NQ-1', labels: ['hdmi', 'seed-03'] },
        { key: 'NQ-2', labels: ['hdmi'] },
      ]),
    ).toEqual({ 'seed-03': 'NQ-1' });
  });
});

describe('loadDemoHistory', () => {
  const ctx = { projectKey: 'NQ', cloudId: 'c1', projectId: '10001', accountId: 'me' };
  let nextKey;
  let created;

  const routes = ({
    existing = [],
    labels = true,
    transitions = [{ id: '31', to: { statusCategory: { key: 'done' } } }],
    failAssignee = false,
    failTransition = () => false,
  } = {}) =>
    requestJira.mockImplementation(async (path, options = {}) => {
      const body = options.body ? JSON.parse(options.body) : null;
      if (path === '/rest/api/3/search/jql')
        return ok({
          issues: existing.map(({ key, labels: l, done }) => ({
            key,
            fields: { labels: l, status: { statusCategory: { key: done ? 'done' : 'new' } } },
          })),
        });
      if (path === '/rest/api/3/issue/createmeta/NQ/issuetypes')
        return ok({ issueTypes: [{ id: '1', name: 'Bug' }] });
      if (path === '/rest/api/3/issue/createmeta/NQ/issuetypes/1')
        return ok({
          fields: [
            ...(labels ? [{ fieldId: 'labels' }] : []),
            { fieldId: 'priority', allowedValues: [{ name: 'High' }, { name: 'Medium' }] },
          ],
        });
      if (path === '/rest/api/3/issue' && options.method === 'POST') {
        if (failAssignee && body.fields.assignee)
          return {
            ok: false,
            status: 400,
            json: async () => ({ errors: { assignee: 'cannot be assigned' } }),
          };
        nextKey += 1;
        created.push({ key: `NQ-${nextKey}`, fields: body.fields });
        return ok({ key: `NQ-${nextKey}` }, 201);
      }
      if (/\/transitions$/.test(path) && !options.method) return ok({ transitions });
      if (/\/transitions$/.test(path) && failTransition(path))
        return {
          ok: false,
          status: 500,
          json: async () => ({ errorMessages: ['Caught PSQLException'] }),
        };
      if (path === '/rest/api/3/issueLinkType')
        return ok({ issueLinkTypes: [{ name: 'Blocks' }, { name: 'Relates' }] });
      if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({});
    });

  beforeEach(() => {
    jest.resetAllMocks();
    nextKey = 100;
    created = [];
    requestTeamworkGraph.mockResolvedValue(graph({}));
  });

  const callsTo = (pattern, method) =>
    requestJira.mock.calls.filter(
      ([path, o]) => pattern.test(path) && (o?.method ?? 'GET') === method,
    );

  it('전부 만들고, 해결된 항목은 코멘트·완료 전환, relates 는 링크를 건다', async () => {
    routes();
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(11);
    expect(result.existing).toBe(0);
    expect(result.assignedBy).toBe('you');
    expect(result.warnings).toEqual([]);
    expect(created.every((c) => c.fields.assignee.accountId === 'me')).toBe(true);
    expect(
      created.find((c) => c.fields.labels.includes('rule-r3')).fields.priority,
    ).toBeUndefined(); // Highest 는 프로젝트에 없음
    const resolvedCount = seedIssues().filter((i) => i.resolved).length;
    expect(callsTo(/\/comment$/, 'POST')).toHaveLength(resolvedCount);
    expect(callsTo(/\/transitions$/, 'POST')).toHaveLength(resolvedCount);
    expect(callsTo(/\/transitions$/, 'GET')).toHaveLength(1); // 전환 id 는 한 번만 찾음
    const links = callsTo(/issueLink$/, 'POST').map(([, o]) => JSON.parse(o.body));
    expect(links).toHaveLength(seedIssues().reduce((n, i) => n + i.relates.length, 0));
    expect(links[0].type).toEqual({ name: 'Relates' });
  });

  it('이미 있는 항목은 건너뛰고, 다 있으면 아무것도 만들지 않는다', async () => {
    routes({
      existing: [
        { key: 'NQ-1', labels: [SEED_LABEL, 'seed-01'] },
        { key: 'NQ-2', labels: [SEED_LABEL, 'seed-02'] },
      ],
    });
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(9);
    expect(result.existing).toBe(2);
    // seed-05 → seed-01, seed-02 는 기존 키로 링크
    const links = callsTo(/issueLink$/, 'POST').map(([, o]) => JSON.parse(o.body));
    expect(links.some((l) => l.outwardIssue.key === 'NQ-1')).toBe(true);

    jest.resetAllMocks();
    routes({
      existing: seedIssues().map((i, n) => ({
        key: `NQ-${n + 1}`,
        labels: [SEED_LABEL, i.id],
        done: i.resolved,
      })),
    });
    const again = await loadDemoHistory(ctx);
    expect(again).toMatchObject({ created: [], existing: 11, resolvedNow: 0, warnings: [] });
    expect(callsTo(/^\/rest\/api\/3\/issue$/, 'POST')).toHaveLength(0);
    expect(callsTo(/\/transitions$/, 'POST')).toHaveLength(0);
  });

  it('완료 전환은 한 건씩, 실패하면 한 번 더 시도하고, 다시 누르면 남은 것만 완료 처리한다', async () => {
    let calls = 0;
    // 첫 시도는 실패, 재시도는 성공 (Jira 클러스터 잠금 오류 흉내)
    routes({ failTransition: () => (calls += 1) % 2 === 1 });
    const first = await loadDemoHistory(ctx);
    const resolvedCount = seedIssues().filter((i) => i.resolved).length;
    expect(first.resolvedNow).toBe(resolvedCount);
    expect(first.warnings).toEqual([]);
    expect(callsTo(/\/transitions$/, 'POST')).toHaveLength(resolvedCount * 2);

    // 지난번에 완료로 못 바꾼 이력(seed-02 는 열림, seed-01 은 완료)이 있으면 그것만 다시
    jest.resetAllMocks();
    routes({
      existing: seedIssues().map((i, n) => ({
        key: `NQ-${n + 1}`,
        labels: [SEED_LABEL, i.id],
        done: i.id !== 'seed-02' && i.resolved,
      })),
    });
    const again = await loadDemoHistory(ctx);
    expect(again).toMatchObject({ created: [], resolvedNow: 1, warnings: [] });
    expect(callsTo(/\/transitions$/, 'POST').map(([path]) => path)).toEqual([
      '/rest/api/3/issue/NQ-2/transitions',
    ]);
  });

  it('재시도도 실패하면 어떤 이슈인지 경고한다', async () => {
    routes({ failTransition: (path) => path.includes('NQ-102') });
    const result = await loadDemoHistory(ctx);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch('NQ-102');
    expect(result.warnings[0]).toMatch('PSQLException');
  });

  it('팀원이 있으면 팀원에게 나눠 맡긴다', async () => {
    routes();
    requestTeamworkGraph.mockImplementation(async (query, variables) => {
      if (query.includes('hdmiDemo_spaceTeams'))
        return graph({
          atlassianTeamsBySpace: edges([
            { __typename: 'AtlassianTeam', id: 'team-l', displayName: 'Display Link Team' },
          ]),
        });
      if (query.includes('hdmiDemo_teamMembers') && variables.teamAri === 'team-l')
        return graph({
          atlassianTeamMembers: edges([
            { __typename: 'AtlassianUser', accountId: 'ann', name: 'Ann' },
          ]),
        });
      return graph({});
    });
    const result = await loadDemoHistory(ctx);
    expect(result.assignedBy).toBe('team');
    expect(
      requestTeamworkGraph.mock.calls.some(([q]) => q.includes('hdmiDemo_spaceWorkItems')),
    ).toBe(false);
    expect(created.every((c) => c.fields.assignee.accountId === 'ann')).toBe(true);
  });

  it('담당자를 못 정하면 담당자 없이 다시 만들고 경고한다', async () => {
    routes({ failAssignee: true });
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(11);
    expect(created.every((c) => !c.fields.assignee)).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch('without an assignee');
  });

  it('완료 전환이 없으면 경고만 하고 계속한다', async () => {
    routes({ transitions: [] });
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(11);
    expect(result.warnings[0]).toMatch('No transition into a done status');
  });

  it('라벨을 못 쓰는 프로젝트면 만들지 않는다', async () => {
    routes({ labels: false });
    expect((await loadDemoHistory(ctx)).error).toMatch('does not support labels');
    expect(created).toHaveLength(0);
  });
});
