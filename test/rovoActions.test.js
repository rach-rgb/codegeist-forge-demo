import { sampleText } from '../src/data/samples';
import { analyzeHdmiLog, getHdmiAnalysis } from '../src/rovo/actions';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const jiraContext = { context: { cloudId: 'c', jira: { issueKey: 'NQ-7', projectKey: 'NQ' } } };
const writes = () =>
  requestJira.mock.calls.filter(
    ([path, options]) => options?.method && !path.startsWith('/rest/api/3/search'),
  );

beforeEach(() => {
  jest.resetAllMocks();
  requestJira.mockResolvedValue(ok({ issues: [] }));
});

describe('analyzeHdmiLog', () => {
  it('빈 로그는 오류', async () => {
    expect((await analyzeHdmiLog({ log: ' ' })).error).toMatch('log is empty');
  });

  it('프로젝트를 모르면 외부 호출 없이 분석만', async () => {
    const result = await analyzeHdmiLog({ log: sampleText('frl-fallback') });
    expect(result).toMatchObject({ verdict: 'issue', projectChecked: null, pastFixes: [] });
    expect(result.findings[0].rule).toBe('R4');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('프로젝트를 알면 비슷한 티켓을 JQL 로 찾고, Teamwork Graph 와 쓰기는 하지 않음', async () => {
    requestJira.mockImplementation(async (path, options) => {
      const open = options?.body?.includes('statusCategory != Done');
      return ok({ issues: open ? [{ key: 'NQ-3', fields: { summary: '[HDMI R4] x' } }] : [] });
    });
    const result = await analyzeHdmiLog({ log: sampleText('frl-fallback'), ...jiraContext });
    expect(result).toMatchObject({ projectChecked: 'NQ', similarTicket: 'NQ-3' });
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });
});

describe('getHdmiAnalysis', () => {
  const stored = { verdict: 'issue', lastOk: 'edid', firstFail: 'link', hits: [], sample: {} };

  it('입력한 이슈 키가 먼저, 잘못된 키면 지금 보는 이슈', async () => {
    requestJira.mockResolvedValue(ok({ value: stored }));
    expect((await getHdmiAnalysis({ issueKey: 'nq-9', ...jiraContext })).issueKey).toBe('NQ-9');
    expect(await getHdmiAnalysis({ issueKey: 'this one', ...jiraContext })).toMatchObject({
      issueKey: 'NQ-7',
      simulated: true,
      firstFailedStage: 'link',
    });
    expect(writes()).toEqual([]);
  });

  it('이슈를 모르거나 저장된 분석이 없으면 오류', async () => {
    expect((await getHdmiAnalysis({})).error).toMatch('No issue key');
    requestJira.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    expect((await getHdmiAnalysis(jiraContext)).error).toMatch('no saved HDMI analysis');
  });
});
