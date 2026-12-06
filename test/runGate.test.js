import { runGate } from '../src/flows/runGate';
import { sampleById } from '../src/data/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const log = (id) => sampleById(id).text;

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.TYPESAFE_API_KEY;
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
    expect(gate.judge).toMatchObject({ provider: 'none', status: 'off' });
    expect(gate.duplicates.source).toBe('jql');
  });
});
