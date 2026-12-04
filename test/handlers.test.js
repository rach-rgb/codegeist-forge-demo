import {
  analyzeLog,
  createDemoIssue,
  createTicket,
  DEMO_ISSUE_LABEL,
  getIssueAnalysis,
  getSamples,
  loadSampleAnalysis,
  STORED_LOG_CHARS,
  toStoredAnalysis,
} from '../src/resolvers/handlers';
import { analyzeLog as runAnalysis } from '../src/analysis';
import { SAMPLES } from '../src/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });

const projectContext = { context: { extension: { project: { key: 'NQ' } } } };
const issueContext = { context: { extension: { issue: { key: 'NQ-1' } } } };
const demoLog = SAMPLES.find((s) => s.id === 'frl-fallback').text;
const normalLog = SAMPLES.find((s) => s.id === 'normal').text;

const mockCreateFlow = () => {
  requestJira
    .mockResolvedValueOnce(ok({ issueTypes: [{ id: '1', name: 'Bug' }] }))
    .mockResolvedValueOnce(
      ok({ fields: [{ fieldId: 'labels' }, { fieldId: 'priority', allowedValues: [{ name: 'High' }, { name: 'Medium' }] }] })
    )
    .mockResolvedValueOnce(ok({ key: 'NQ-9', self: 'https://api.atlassian.com/ex/jira/c/rest/api/3/issue/9' }, 201))
    .mockResolvedValueOnce(ok({ baseUrl: 'https://x.atlassian.net' }))
    .mockResolvedValueOnce(ok({}, 200));
};

beforeEach(() => {
  jest.resetAllMocks();
  // Calls after the prepared responses (such as saving the decision record) succeed.
  requestJira.mockResolvedValue(ok({}));
});

describe('getSamples', () => {
  it('returns the 5 samples', async () => {
    const { samples } = await getSamples();
    expect(samples.map((s) => s.id)).toEqual(['frl-fallback', 'frl-black', 'edid-fail', 'hpd-storm', 'normal']);
  });

  it('turns on the temporary image spike only when SPIKE_IMAGE is 1', async () => {
    expect((await getSamples(undefined, {})).spikeImage).toBe(false);
    expect((await getSamples(undefined, { SPIKE_IMAGE: '1' })).spikeImage).toBe(true);
  });
});

describe('analyzeLog', () => {
  it('errors on empty input', async () => {
    await expect(analyzeLog({ payload: { text: '  ' } })).resolves.toEqual({
      error: 'Paste a log or pick a sample.',
    });
  });

  it('returns the analysis and ticket draft without calling Jira', async () => {
    const result = await analyzeLog({ payload: { text: demoLog } });
    expect(result.analysis.verdict).toBe('issue');
    expect(result.draft.priority).toBe('Medium');
    expect(result.priorities).toContain('Highest');
    expect(requestJira).not.toHaveBeenCalled();
  });
});

describe('createTicket', () => {
  it('errors without a project context', async () => {
    const result = await createTicket({ payload: { text: demoLog }, context: {} });
    expect(result.error).toMatch('Could not find the project');
  });

  it('creates nothing for a normal log', async () => {
    const result = await createTicket({ payload: { text: normalLog }, ...projectContext });
    expect(result.error).toMatch('No problem was found');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('creates the issue with the edited summary and priority and stores the analysis', async () => {
    mockCreateFlow();

    const result = await createTicket({
      payload: { text: demoLog, summary: '  Edited summary  ', priority: 'High' },
      ...projectContext,
    });

    expect(result).toMatchObject({ key: 'NQ-9', url: 'https://x.atlassian.net/browse/NQ-9', warnings: [] });
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.summary).toBe('Edited summary');
    expect(fields.priority).toEqual({ name: 'High' });
    expect(fields.labels).toContain('rule-r4');

    const [propPath, propOptions] = requestJira.mock.calls[4];
    expect(propPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-analysis');
    const stored = JSON.parse(propOptions.body);
    expect(stored).toMatchObject({ version: 1, verdict: 'issue', log: demoLog, logTruncated: false });
    expect(stored.hits[0].id).toBe('R4');

    const [verdictPath, verdictOptions] = requestJira.mock.calls[5];
    expect(verdictPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-verdict');
    const verdict = JSON.parse(verdictOptions.body);
    expect(verdict.records).toHaveLength(1);
    expect(verdict.records[0]).toMatchObject({ decision: 'new', ruleRecommended: 'new', provider: 'none', rules: ['R4'] });
  });

  it('replaces an unknown priority with the draft value', async () => {
    mockCreateFlow();
    await createTicket({ payload: { text: demoLog, priority: 'Urgent!' }, ...projectContext });
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.priority).toEqual({ name: 'Medium' });
    expect(fields.summary).toMatch('[HDMI]');
  });

  it('still returns the issue with a warning when saving the property fails', async () => {
    requestJira
      .mockResolvedValueOnce(ok({ issueTypes: [{ id: '1', name: 'Bug' }] }))
      .mockResolvedValueOnce(ok({ fields: [] }))
      .mockResolvedValueOnce(ok({ key: 'NQ-10', self: '' }, 201))
      .mockResolvedValueOnce(ok({ baseUrl: 'https://x.atlassian.net' }))
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) });

    const result = await createTicket({ payload: { text: demoLog }, ...projectContext });
    expect(result.key).toBe('NQ-10');
    expect(result.warnings.at(-1)).toMatch('Could not save the analysis');
  });
});

describe('createDemoIssue', () => {
  it('errors without a project context, and on an unknown sample without calling Jira', async () => {
    expect((await createDemoIssue({ payload: {}, context: {} })).error).toMatch('Could not find the project');
    expect((await createDemoIssue({ payload: { sampleId: 'nope' }, ...projectContext })).error).toBe('Unknown sample.');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('creates a ticket from the default sample, marked as a simulated demo', async () => {
    mockCreateFlow();
    const result = await createDemoIssue({ payload: undefined, ...projectContext });

    expect(result).toMatchObject({ key: 'NQ-9', warnings: [], sample: { id: 'frl-fallback', kind: 'Simulated' } });
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.summary).toBe('[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)');
    expect(fields.labels).toEqual(expect.arrayContaining(['rule-r4', DEMO_ISSUE_LABEL]));
    expect(fields.description.content[0].content[0].text).toMatch('Demo issue from the built-in sample');

    const stored = JSON.parse(requestJira.mock.calls[4][1].body);
    expect(stored.sample).toEqual({ id: 'frl-fallback', title: SAMPLES[0].title, kind: 'Simulated' });
    expect(stored.log).toBe(demoLog);
    const verdict = JSON.parse(requestJira.mock.calls[5][1].body);
    expect(verdict.records[0]).toMatchObject({ decision: 'new', ruleRecommended: 'new' });
  });

  it('does not create a ticket from the normal sample', async () => {
    expect((await createDemoIssue({ payload: { sampleId: 'normal' }, ...projectContext })).error).toMatch('No problem was found');
    expect(requestJira).not.toHaveBeenCalled();
  });
});

describe('loadSampleAnalysis', () => {
  const notFound = { ok: false, status: 404, json: async () => ({}) };

  it('errors without an issue context or on an unknown sample', async () => {
    expect((await loadSampleAnalysis({ payload: {}, context: {} })).error).toBe('Could not find the issue context.');
    expect((await loadSampleAnalysis({ payload: { sampleId: 'nope' }, ...issueContext })).error).toBe('Unknown sample.');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('never overwrites an existing analysis', async () => {
    requestJira.mockResolvedValueOnce(ok({ value: { verdict: 'issue' } })).mockResolvedValueOnce(notFound);
    const result = await loadSampleAnalysis({ payload: {}, ...issueContext });
    expect(result.error).toMatch('already has an analysis');
    expect(requestJira.mock.calls.some(([, o]) => o?.method === 'PUT')).toBe(false);
  });

  it('stores the sample analysis on the current issue and writes nothing else', async () => {
    requestJira.mockResolvedValueOnce(notFound).mockResolvedValueOnce(notFound).mockResolvedValueOnce(ok({}));
    const result = await loadSampleAnalysis({ payload: {}, ...issueContext });

    expect(result).toMatchObject({ issueKey: 'NQ-1', verdict: null, analysis: { verdict: 'issue', sample: { id: 'frl-fallback' } } });
    expect(Object.keys(result.outcomes)).toEqual(['confirmed', 'rejected', 'needs-more-data']);
    const writes = requestJira.mock.calls.filter(([, o]) => o?.method);
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe('/rest/api/3/issue/NQ-1/properties/hdmi-analysis');
    expect(JSON.parse(writes[0][1].body).hits[0].id).toBe('R4');
  });
});

describe('toStoredAnalysis', () => {
  it('truncates long logs and stays within 32KB', () => {
    const long = `${demoLog}\n${'x'.repeat(50000)}`;
    const stored = toStoredAnalysis(runAnalysis(long), long);
    expect(stored.log).toHaveLength(STORED_LOG_CHARS);
    expect(stored.logTruncated).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(stored))).toBeLessThan(32 * 1024);
  });
});

describe('getIssueAnalysis', () => {
  it('errors without an issue context', async () => {
    await expect(getIssueAnalysis({ context: {} })).resolves.toEqual({
      error: 'Could not find the issue context.',
    });
  });

  it('returns null when there is no stored analysis', async () => {
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    const result = await getIssueAnalysis(issueContext);
    expect(result).toMatchObject({ issueKey: 'NQ-1', analysis: null, verdict: null });
    expect(Object.keys(result.outcomes)).toEqual(['confirmed', 'rejected', 'needs-more-data']);
  });
});
