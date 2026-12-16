import { confirmGate, runGate } from '../src/flows/runGate';
import { sampleById } from '../src/data/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const log = (id) => sampleById(id).text;

beforeEach(() => {
  jest.resetAllMocks();
  requestJira.mockResolvedValue(ok({ issues: [] }));
  requestTeamworkGraph.mockResolvedValue(ok({ data: {} }));
});

describe('runGate (리졸버 context 없이 호출)', () => {
  it('정상 로그는 외부 호출 없이 normal', async () => {
    const { analysis, gate } = await runGate({ text: log('normal'), projectKey: 'NQ' });
    expect(analysis.verdict).toBe('normal');
    expect(gate.recommendation.decision).toBe('normal');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('값만으로 판정 게이트를 돌리고 분석 결과를 같이 돌려줌', async () => {
    const { analysis, gate } = await runGate({
      text: log('frl-fallback'),
      projectKey: 'NQ',
      projectId: '1',
      cloudId: 'c',
    });
    expect(analysis.hits[0].id).toBe('R4');
    expect(gate.recommendation.decision).toBe('new');
    expect(gate.duplicates.source).toBe('jql');
    expect(gate.knownCauses).toMatchObject({ items: [], causes: 0, note: null });
  });
});

describe('confirmGate (쓰기 직전 서버 판정 게이트)', () => {
  const input = { text: log('frl-fallback'), projectKey: 'NQ', projectId: '1', cloudId: 'c' };

  it('사람의 결정이 서버 권고와 같으면 진행한다', async () => {
    const result = await confirmGate({ ...input, chosen: 'new' });
    expect(result.error).toBeUndefined();
    expect(result.gate.recommendation.decision).toBe('new');
    expect(result.analysis.hits[0].id).toBe('R4');
  });

  it('권고와 다르면 override 없이는 막고 새 판정 결과를 돌려준다', async () => {
    const result = await confirmGate({ ...input, chosen: 'add' });
    expect(result.error).toMatch('Open a new ticket');
    expect(result.gate.recommendation.decision).toBe('new');
    expect(result.analysis).toBeUndefined();
  });

  it('사람이 권고를 보고 바꿨으면(override) 진행한다', async () => {
    const result = await confirmGate({ ...input, chosen: 'add', override: true });
    expect(result.error).toBeUndefined();
  });
});

describe('담당 티켓 수', () => {
  it('열린 사례 티켓만 센다', async () => {
    const graph = (data) => ok({ data });
    const edges = (nodes) => ({ edges: nodes.map((node) => ({ node })) });
    requestTeamworkGraph.mockImplementation(async (query) => {
      if (query.includes('spaceTeams'))
        return graph({ atlassianTeamsBySpace: edges([{ id: 't', displayName: 'Display' }]) });
      if (query.includes('teamMembers'))
        return graph({ atlassianTeamMembers: edges([{ accountId: 'u1', name: 'Kim' }]) });
      return graph({});
    });
    const assigned = (summary) => ({ fields: { summary, assignee: { accountId: 'u1' } } });
    let jql = '';
    requestJira.mockImplementation(async (path, options) => {
      const body = options?.body ? JSON.parse(options.body) : {};
      if (!body.jql?.includes('assignee in')) return ok({ issues: [] });
      jql = body.jql;
      return ok({
        issues: [assigned('[HDMI R4] a'), assigned('[HDMI cause] cable')],
        isLast: true,
      });
    });

    const { gate } = await runGate({
      text: log('frl-fallback'),
      projectKey: 'NQ',
      projectId: '1',
      cloudId: 'c',
    });

    expect(jql).toContain('statusCategory != Done');
    expect(gate.recommendation.assignee).toMatchObject({ accountId: 'u1', hdmiLoad: 1 });
  });
});
