import { existingSeedKeys, loadDemoHistory } from '../src/demo/loader';
import { matchSeedTeams, planAssignees, SEED_ISSUES, SEED_LABEL } from '../src/demo/seed';
import { matchDuplicates } from '../src/gate/recommend';
import { analyzeLog as runAnalysis } from '../src/analysis';
import { buildSummary } from '../src/analysis/ticket';
import { SAMPLES } from '../src/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const graph = (data) => ok({ data });
const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });

describe('demo history data', () => {
  it('has 11 items with unique ids, and relates only points at existing ids', () => {
    const ids = SEED_ISSUES.map((i) => i.id);
    expect(ids).toHaveLength(11);
    expect(new Set(ids).size).toBe(ids.length);
    SEED_ISSUES.forEach((i) => i.relates.forEach((r) => expect(ids).toContain(r)));
  });

  it('uses the same summary and label format as tickets the app creates', () => {
    const issue = SEED_ISSUES.find((i) => i.id === 'seed-01');
    expect(issue.summary).toBe('[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)');
    expect(issue.labels).toEqual(['hdmi', 'display-evidence', 'stage-link', 'rule-r4', SEED_LABEL, 'seed-01']);
    expect(issue.team).toBe('link');
  });

  it('matches the default demo sample with exactly one open demo history item (seed-05)', () => {
    const analysis = runAnalysis(SAMPLES.find((s) => s.id === 'frl-fallback').text);
    const open = SEED_ISSUES.filter((i) => !i.resolved).map((i) => ({ key: i.id, summary: i.summary }));
    expect(matchDuplicates(analysis, open).map((i) => i.key)).toEqual(['seed-05']);
  });

  it('pairs each failing sample with demo history of the same summary, so the gate has something to show', () => {
    const summaryOf = (id) => buildSummary(runAnalysis(SAMPLES.find((s) => s.id === id).text));
    const seed = (id) => SEED_ISSUES.find((i) => i.id === id);
    // default demo: the open seed-05 is the exact duplicate → "add evidence"; seed-01 is its resolved precedent
    expect(seed('seed-05')).toMatchObject({ summary: summaryOf('frl-fallback'), resolved: false });
    expect(seed('seed-01')).toMatchObject({ summary: summaryOf('frl-fallback'), resolved: true });
    // black screen: only resolved history (cable cause) → "new ticket" with history
    expect(seed('seed-03')).toMatchObject({ summary: summaryOf('frl-black'), resolved: true });
    expect(SEED_ISSUES.filter((i) => i.ruleId === 'R3').every((i) => i.resolved)).toBe(true);
    expect(seed('seed-06')).toMatchObject({ summary: summaryOf('edid-fail'), resolved: true });
    expect(seed('seed-09')).toMatchObject({ summary: summaryOf('hpd-storm'), resolved: true });
  });

  it('routes the source-side cause (seed-08) to the source team, the rest by stage', () => {
    expect(SEED_ISSUES.find((i) => i.id === 'seed-08')).toMatchObject({ ruleId: 'R6', stage: 'edid', team: 'source' });
    expect(SEED_ISSUES.find((i) => i.id === 'seed-06').team).toBe('firmware');
    expect(SEED_ISSUES.find((i) => i.id === 'seed-11').team).toBe('link');
  });

  it('picks the link, firmware and source teams by name, otherwise in order', () => {
    const fw = { id: 'f', name: 'Display Firmware Team' };
    const link = { id: 'l', name: 'HDMI Link Squad' };
    const src = { id: 's', name: 'Source Platform Team' };
    expect(matchSeedTeams([fw, link, src])).toEqual({ link, firmware: fw, source: src });
    expect(matchSeedTeams([fw, link])).toEqual({ link, firmware: fw, source: fw });
    const only = { id: 'x', name: 'HDMI Display Squad' };
    expect(matchSeedTeams([only])).toEqual({ link: only, firmware: only, source: only });
    expect(matchSeedTeams([])).toEqual({ link: null, firmware: null, source: null });
  });

  it('rotates through team members as assignees, or the person who clicked if there are none', () => {
    const teams = [
      { id: 'l', name: 'Link', members: [{ accountId: 'a' }, { accountId: 'b' }] },
      { id: 'f', name: 'Firmware', members: [] },
    ];
    const plan = planAssignees(SEED_ISSUES, teams, 'me');
    const linkIssues = SEED_ISSUES.filter((i) => i.team === 'link').map((i) => plan[i.id]);
    expect(linkIssues.slice(0, 3)).toEqual(['a', 'b', 'a']);
    SEED_ISSUES.filter((i) => i.team === 'firmware').forEach((i) => expect(plan[i.id]).toBe('me'));
  });

  it('existingSeedKeys finds keys by the seed-XX label', () => {
    expect(existingSeedKeys([{ key: 'NQ-1', labels: ['hdmi', 'seed-03'] }, { key: 'NQ-2', labels: ['hdmi'] }])).toEqual({ 'seed-03': 'NQ-1' });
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
      if (path === '/rest/api/3/issue/createmeta/NQ/issuetypes') return ok({ issueTypes: [{ id: '1', name: 'Bug' }] });
      if (path === '/rest/api/3/issue/createmeta/NQ/issuetypes/1')
        return ok({ fields: [...(labels ? [{ fieldId: 'labels' }] : []), { fieldId: 'priority', allowedValues: [{ name: 'High' }, { name: 'Medium' }] }] });
      if (path === '/rest/api/3/issue' && options.method === 'POST') {
        if (failAssignee && body.fields.assignee) return { ok: false, status: 400, json: async () => ({ errors: { assignee: 'cannot be assigned' } }) };
        nextKey += 1;
        created.push({ key: `NQ-${nextKey}`, fields: body.fields });
        return ok({ key: `NQ-${nextKey}` }, 201);
      }
      if (/\/transitions$/.test(path) && !options.method) return ok({ transitions });
      if (/\/transitions$/.test(path) && failTransition(path)) return { ok: false, status: 500, json: async () => ({ errorMessages: ['Caught PSQLException'] }) };
      if (path === '/rest/api/3/issueLinkType') return ok({ issueLinkTypes: [{ name: 'Blocks' }, { name: 'Relates' }] });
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
    requestJira.mock.calls.filter(([path, o]) => pattern.test(path) && (o?.method ?? 'GET') === method);

  it('creates everything, comments on and transitions resolved items, and links relates', async () => {
    routes();
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(11);
    expect(result.existing).toBe(0);
    expect(result.assignedBy).toBe('you');
    expect(result.warnings).toEqual([]);
    expect(created.every((c) => c.fields.assignee.accountId === 'me')).toBe(true);
    expect(created.find((c) => c.fields.labels.includes('rule-r3')).fields.priority).toBeUndefined(); // Highest is not available in the project
    const resolvedCount = SEED_ISSUES.filter((i) => i.resolved).length;
    expect(callsTo(/\/comment$/, 'POST')).toHaveLength(resolvedCount);
    expect(callsTo(/\/transitions$/, 'POST')).toHaveLength(resolvedCount);
    expect(callsTo(/\/transitions$/, 'GET')).toHaveLength(1); // the transition id is looked up once
    const links = callsTo(/issueLink$/, 'POST').map(([, o]) => JSON.parse(o.body));
    expect(links).toHaveLength(SEED_ISSUES.reduce((n, i) => n + i.relates.length, 0));
    expect(links[0].type).toEqual({ name: 'Relates' });
  });

  it('skips existing items, and creates nothing when all exist', async () => {
    routes({ existing: [{ key: 'NQ-1', labels: [SEED_LABEL, 'seed-01'] }, { key: 'NQ-2', labels: [SEED_LABEL, 'seed-02'] }] });
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(9);
    expect(result.existing).toBe(2);
    // seed-05 → seed-01 and seed-02 are linked by their existing keys
    const links = callsTo(/issueLink$/, 'POST').map(([, o]) => JSON.parse(o.body));
    expect(links.some((l) => l.outwardIssue.key === 'NQ-1')).toBe(true);

    jest.resetAllMocks();
    routes({ existing: SEED_ISSUES.map((i, n) => ({ key: `NQ-${n + 1}`, labels: [SEED_LABEL, i.id], done: i.resolved })) });
    const again = await loadDemoHistory(ctx);
    expect(again).toMatchObject({ created: [], existing: 11, resolvedNow: 0, warnings: [] });
    expect(callsTo(/^\/rest\/api\/3\/issue$/, 'POST')).toHaveLength(0);
    expect(callsTo(/\/transitions$/, 'POST')).toHaveLength(0);
  });

  it('transitions one at a time, retries once on failure, and only finishes the remaining ones when clicked again', async () => {
    let calls = 0;
    // the first attempt fails and the retry succeeds (mimics a Jira cluster lock error)
    routes({ failTransition: () => (calls += 1) % 2 === 1 });
    const first = await loadDemoHistory(ctx);
    const resolvedCount = SEED_ISSUES.filter((i) => i.resolved).length;
    expect(first.resolvedNow).toBe(resolvedCount);
    expect(first.warnings).toEqual([]);
    expect(callsTo(/\/transitions$/, 'POST')).toHaveLength(resolvedCount * 2);

    // history that was not moved to done last time (seed-02 open, seed-01 done) is retried alone
    jest.resetAllMocks();
    routes({
      existing: SEED_ISSUES.map((i, n) => ({ key: `NQ-${n + 1}`, labels: [SEED_LABEL, i.id], done: i.id !== 'seed-02' && i.resolved })),
    });
    const again = await loadDemoHistory(ctx);
    expect(again).toMatchObject({ created: [], resolvedNow: 1, warnings: [] });
    expect(callsTo(/\/transitions$/, 'POST').map(([path]) => path)).toEqual(['/rest/api/3/issue/NQ-2/transitions']);
  });

  it('warns with the issue key when the retry also fails', async () => {
    routes({ failTransition: (path) => path.includes('NQ-102') });
    const result = await loadDemoHistory(ctx);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch('NQ-102');
    expect(result.warnings[0]).toMatch('PSQLException');
  });

  it('splits the work between team members when there are members', async () => {
    routes();
    requestTeamworkGraph.mockImplementation(async (query, variables) => {
      if (query.includes('hdmiDemo_spaceTeams'))
        return graph({ atlassianTeamsBySpace: edges([{ __typename: 'AtlassianTeam', id: 'team-l', displayName: 'Display Link Team' }]) });
      if (query.includes('hdmiDemo_teamMembers') && variables.teamAri === 'team-l')
        return graph({ atlassianTeamMembers: edges([{ __typename: 'AtlassianUser', accountId: 'ann', name: 'Ann' }]) });
      return graph({});
    });
    const result = await loadDemoHistory(ctx);
    expect(result.assignedBy).toBe('team');
    expect(requestTeamworkGraph.mock.calls.some(([q]) => q.includes('hdmiDemo_spaceWorkItems'))).toBe(false);
    expect(created.every((c) => c.fields.assignee.accountId === 'ann')).toBe(true);
  });

  it('creates without an assignee and warns when assigning fails', async () => {
    routes({ failAssignee: true });
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(11);
    expect(created.every((c) => !c.fields.assignee)).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch('assignee');
  });

  it('only warns and continues when there is no done transition', async () => {
    routes({ transitions: [] });
    const result = await loadDemoHistory(ctx);
    expect(result.created).toHaveLength(11);
    expect(result.warnings[0]).toMatch('No transition into a done status');
  });

  it('creates nothing in a project without labels', async () => {
    routes({ labels: false });
    expect((await loadDemoHistory(ctx)).error).toMatch('labels');
    expect(created).toHaveLength(0);
  });
});
