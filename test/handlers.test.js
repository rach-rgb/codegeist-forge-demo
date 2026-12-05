import {
  analyzeLog,
  countDemoTickets,
  createDemoIssue,
  createTicket,
  generateScenarioLog,
  getIssueAnalysis,
  getSamples,
  getTrackedCases,
  loadSampleAnalysis,
  validateClaim,
} from '../src/resolvers/handlers';
import { DEMO_ISSUE_LABEL } from '../src/core/constant/demo';
import { STORED_VERSION, toStoredAnalysis } from '../src/flows/tickets';
import { STORED_LOG_CHARS } from '../src/core/analysis/ticket';
import { SCENARIO_CATALOG } from '../src/core/analysis/logGenerator';
import { analyzeAndValidate, analyzeLog as runAnalysis } from '../src/core/analysis';
import { sampleText, SAMPLES } from '../src/data/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });

const projectContext = { context: { extension: { project: { key: 'NQ' } } } };
const issueContext = { context: { extension: { issue: { key: 'NQ-1' } } } };
const demoLog = sampleText('frl-fallback');
const normalLog = sampleText('normal');

const mockCreateFlow = () => {
  requestJira
    .mockResolvedValueOnce(ok({ issueTypes: [{ id: '1', name: 'Bug' }] }))
    .mockResolvedValueOnce(
      ok({
        fields: [
          { fieldId: 'labels' },
          { fieldId: 'priority', allowedValues: [{ name: 'High' }, { name: 'Medium' }] },
        ],
      }),
    )
    .mockResolvedValueOnce(
      ok({ key: 'NQ-9', self: 'https://api.atlassian.com/ex/jira/c/rest/api/3/issue/9' }, 201),
    )
    .mockResolvedValueOnce(ok({ baseUrl: 'https://x.atlassian.net' }))
    .mockResolvedValueOnce(ok({}, 200));
};

beforeEach(() => {
  jest.resetAllMocks();
  // 순서대로 준비한 응답 뒤의 호출(판정 기록 저장 등)은 성공으로 봅니다.
  requestJira.mockResolvedValue(ok({}));
});

describe('getSamples', () => {
  it('샘플 5종을 돌려준다', async () => {
    const { samples } = await getSamples();
    expect(samples.map((s) => s.id)).toEqual([
      'frl-fallback',
      'frl-black',
      'edid-fail',
      'hpd-storm',
      'normal',
    ]);
  });
});

describe('analyzeLog', () => {
  it('빈 입력이면 오류', async () => {
    await expect(analyzeLog({ payload: { text: '  ' } })).resolves.toEqual({
      error: 'Paste a log or pick a sample.',
    });
  });

  it('분석 결과와 티켓 초안을 돌려주고 Jira 는 부르지 않는다', async () => {
    const result = await analyzeLog({ payload: { text: demoLog } });
    expect(result.analysis.verdict).toBe('issue');
    expect(result.draft.priority).toBe('Medium');
    expect(result.priorities).toContain('Highest');
    expect(requestJira).not.toHaveBeenCalled();
  });
});

describe('createTicket', () => {
  it('프로젝트 컨텍스트가 없으면 오류', async () => {
    const result = await createTicket({ payload: { text: demoLog }, context: {} });
    expect(result.error).toMatch('Could not find the project');
  });

  it('정상 로그면 만들지 않는다', async () => {
    const result = await createTicket({ payload: { text: normalLog }, ...projectContext });
    expect(result.error).toMatch('No problem was found');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('화면에서 고친 요약·우선순위로 이슈를 만들고 분석 결과를 저장한다', async () => {
    mockCreateFlow();

    const result = await createTicket({
      payload: { text: demoLog, summary: '  Edited summary  ', priority: 'High' },
      ...projectContext,
    });

    expect(result).toMatchObject({
      key: 'NQ-9',
      url: 'https://x.atlassian.net/browse/NQ-9',
      warnings: [],
    });
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.summary).toBe('Edited summary');
    expect(fields.priority).toEqual({ name: 'High' });
    expect(fields.labels).toContain('rule-r4');

    const [propPath, propOptions] = requestJira.mock.calls[4];
    expect(propPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-analysis');
    const stored = JSON.parse(propOptions.body);
    expect(stored).toMatchObject({
      version: STORED_VERSION,
      verdict: 'issue',
      log: demoLog,
      logTruncated: false,
    });
    expect(stored.hits[0].id).toBe('R4');

    const [verdictPath, verdictOptions] = requestJira.mock.calls[5];
    expect(verdictPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-verdict');
    const verdict = JSON.parse(verdictOptions.body);
    expect(verdict.records).toHaveLength(1);
    expect(verdict.records[0]).toMatchObject({
      decision: 'new',
      ruleRecommended: 'new',
      provider: 'none',
      rules: ['R4'],
    });
  });

  it('모르는 우선순위는 초안 값으로 바꾼다', async () => {
    mockCreateFlow();
    await createTicket({ payload: { text: demoLog, priority: 'Urgent!' }, ...projectContext });
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.priority).toEqual({ name: 'Medium' });
    expect(fields.summary).toMatch('[HDMI R4]');
  });

  it('속성 저장이 실패해도 이슈는 돌려주고 경고를 붙인다', async () => {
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

describe('toStoredAnalysis', () => {
  it('긴 로그는 잘라서 저장하고 32KB 안에 든다', () => {
    const long = `${demoLog}\n${'x'.repeat(50000)}`;
    const stored = toStoredAnalysis(runAnalysis(long), long);
    expect(stored.log).toHaveLength(STORED_LOG_CHARS);
    expect(stored.logTruncated).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(stored))).toBeLessThan(32 * 1024);
  });

  it('v3: 가설·EDID·인과 주장 검사 요약도 저장한다', () => {
    const stored = toStoredAnalysis(analyzeAndValidate(demoLog), demoLog);
    expect(stored.version).toBe(3);
    expect(stored.hypotheses.map((h) => h.kind)).toEqual(['rule', 'pc-blindspot', 'null-check']);
    expect(stored.edid).toMatchObject({
      manufacturer: 'ZZK',
      modelName: 'Kite27-UHD120',
      checksumOk: true,
      maxFrl: '12G×4',
    });
    expect(stored.causalValidation).toMatchObject({ passed: true, droppedLines: 0 });
  });

  it('v2: 타임라인과 근거 확인 결과를 저장한다', () => {
    const stored = toStoredAnalysis(analyzeAndValidate(demoLog), demoLog);
    expect(stored.version).toBe(STORED_VERSION);
    expect(stored.timeline.events.length).toBeGreaterThan(0);
    expect(stored.validation).toMatchObject({ dropped: [] });
    expect(stored.hits[0].evidence[0].verified).toBe(true);
  });

  it('이벤트가 아주 많아도 타임라인을 줄여 32KB 안에 든다', () => {
    const many = Array.from(
      { length: 3000 },
      (_, i) =>
        `10:00:${String(i % 60).padStart(2, '0')}.000 SNK HPD state=${i % 2 ? 'LOW' : 'HIGH'} port=HDMI1 extra=${'y'.repeat(40)}`,
    ).join('\n');
    const stored = toStoredAnalysis(analyzeAndValidate(many), many);
    expect(stored.timeline.truncated).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(stored))).toBeLessThan(32 * 1024);
  });
});

describe('getIssueAnalysis', () => {
  it('이슈 컨텍스트가 없으면 오류', async () => {
    await expect(getIssueAnalysis({ context: {} })).resolves.toEqual({
      error: 'Could not find the issue context.',
    });
  });

  it('저장된 분석 결과가 없으면 null', async () => {
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    const result = await getIssueAnalysis(issueContext);
    expect(result).toMatchObject({ issueKey: 'NQ-1', analysis: null, verdict: null });
    expect(Object.keys(result.outcomes)).toEqual(['confirmed', 'rejected', 'needs-more-data']);
  });
});

describe('createDemoIssue', () => {
  it('프로젝트 컨텍스트가 없거나 모르는 샘플이면 Jira 를 부르지 않고 오류', async () => {
    expect((await createDemoIssue({ payload: {}, context: {} })).error).toMatch(
      'Could not find the project',
    );
    expect(
      (await createDemoIssue({ payload: { sampleId: 'nope' }, ...projectContext })).error,
    ).toBe('Unknown sample.');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('기본 샘플로 티켓을 만들고 Simulated 데모로 표시한다', async () => {
    requestJira.mockResolvedValueOnce(ok({ issues: [] })); // 이전 데모 티켓 검색 (없음)
    mockCreateFlow();
    const result = await createDemoIssue({ payload: undefined, ...projectContext });

    expect(result).toMatchObject({
      key: 'NQ-9',
      warnings: [],
      sample: { id: 'frl-fallback', kind: 'Simulated' },
    });
    const fields = JSON.parse(requestJira.mock.calls[3][1].body).fields;
    expect(fields.summary).toBe(
      '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)',
    );
    expect(fields.labels).toEqual(expect.arrayContaining(['rule-r4', DEMO_ISSUE_LABEL]));
    expect(fields.description.content[0].content[0].text).toMatch(
      'Demo issue from the built-in sample',
    );

    const put = (key) =>
      requestJira.mock.calls.find(([path, o]) => o?.method === 'PUT' && path.endsWith(key));
    const stored = JSON.parse(put('hdmi-analysis')[1].body);
    expect(stored.sample).toEqual({
      id: 'frl-fallback',
      title: SAMPLES[0].title,
      kind: 'Simulated',
    });
    expect(stored.log).toBe(demoLog);
    const verdict = JSON.parse(put('hdmi-verdict')[1].body);
    expect(verdict.records[0]).toMatchObject({ decision: 'new', ruleRecommended: 'new' });
  });

  it('정상 샘플로는 티켓을 만들지 않는다', async () => {
    expect(
      (await createDemoIssue({ payload: { sampleId: 'normal' }, ...projectContext })).error,
    ).toMatch('No problem was found');
    expect(
      requestJira.mock.calls.some(
        ([path, o]) => path === '/rest/api/3/issue' && o?.method === 'POST',
      ),
    ).toBe(false);
  });
});

describe('loadSampleAnalysis', () => {
  const notFound = { ok: false, status: 404, json: async () => ({}) };

  it('이슈 컨텍스트가 없거나 모르는 샘플이면 오류', async () => {
    expect((await loadSampleAnalysis({ payload: {}, context: {} })).error).toBe(
      'Could not find the issue context.',
    );
    expect(
      (await loadSampleAnalysis({ payload: { sampleId: 'nope' }, ...issueContext })).error,
    ).toBe('Unknown sample.');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('이미 있는 분석은 덮어쓰지 않는다', async () => {
    requestJira
      .mockResolvedValueOnce(ok({ value: { verdict: 'issue' } }))
      .mockResolvedValueOnce(notFound);
    const result = await loadSampleAnalysis({ payload: {}, ...issueContext });
    expect(result.error).toMatch('already has an analysis');
    expect(requestJira.mock.calls.some(([, o]) => o?.method === 'PUT')).toBe(false);
  });

  it('샘플 분석을 지금 이슈에 저장하고 그 밖에는 쓰지 않는다', async () => {
    requestJira
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(ok({}));
    const result = await loadSampleAnalysis({ payload: {}, ...issueContext });

    expect(result).toMatchObject({
      issueKey: 'NQ-1',
      verdict: null,
      analysis: { verdict: 'issue', sample: { id: 'frl-fallback' } },
    });
    expect(Object.keys(result.outcomes)).toEqual(['confirmed', 'rejected', 'needs-more-data']);
    const writes = requestJira.mock.calls.filter(([, o]) => o?.method);
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe('/rest/api/3/issue/NQ-1/properties/hdmi-analysis');
    expect(JSON.parse(writes[0][1].body).hits[0].id).toBe('R4');
  });
});

describe('analyzeLog: Wave 2 계약 필드', () => {
  it('hypotheses·edid·causalValidation 을 붙이고 기존 validation 은 그대로 둔다', async () => {
    const { analysis } = await analyzeLog({ payload: { text: demoLog } });
    expect(analysis.validation).toMatchObject({ dropped: [] });
    expect(analysis.hypotheses.find((h) => h.kind === 'rule').ruleId).toBe('R4');
    expect(analysis.causalValidation).toEqual(
      expect.objectContaining({
        passed: expect.any(Boolean),
        verifiedLines: expect.any(Number),
        droppedLines: 0,
        uncertainContext: expect.any(Boolean),
        hasSourceBlindSpot: expect.any(Boolean),
        violations: expect.any(Array),
      }),
    );
    expect(analysis.edid).toMatchObject({
      manufacturer: 'ZZK',
      modelName: 'Kite27-UHD120',
      checksumOk: true,
      maxFrl: '12G×4',
    });
  });
});

describe('데모 값 채우기 전 삭제', () => {
  const deleted = () =>
    requestJira.mock.calls.filter(([, o]) => o?.method === 'DELETE').map(([path]) => path);

  it('countDemoTickets 는 데모 라벨 티켓 수만 센다', async () => {
    requestJira.mockResolvedValueOnce(
      ok({
        issues: [
          { key: 'NQ-1', fields: {} },
          { key: 'NQ-2', fields: {} },
        ],
      }),
    );
    expect(await countDemoTickets(projectContext)).toEqual({ count: 2 });
    const body = JSON.parse(requestJira.mock.calls[0][1].body);
    expect(body.jql).toBe(
      'project = "NQ" AND labels in ("hdmi-demo-seed-v2", "hdmi-demo-seed", "hdmi-demo-sample")',
    );
    expect((await countDemoTickets({ context: {} })).error).toMatch('Could not find the project');
  });

  it('createDemoIssue 는 새 티켓을 만들기 전에 데모 티켓을 지운다', async () => {
    requestJira.mockResolvedValueOnce(
      ok({
        issues: [
          { key: 'NQ-1', fields: {} },
          { key: 'NQ-2', fields: {} },
        ],
      }),
    );
    requestJira.mockResolvedValueOnce(ok({}, 204)).mockResolvedValueOnce(ok({}, 204));
    mockCreateFlow();
    const result = await createDemoIssue({ payload: undefined, ...projectContext });
    expect(deleted()).toEqual(['/rest/api/3/issue/NQ-1', '/rest/api/3/issue/NQ-2']);
    expect(result).toMatchObject({ key: 'NQ-9', removed: 2 });
  });

  it('하나라도 못 지우면 새로 만들지 않고 오류', async () => {
    requestJira.mockResolvedValueOnce(ok({ issues: [{ key: 'NQ-1', fields: {} }] }));
    requestJira.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ errorMessages: ['No permission to delete'] }),
    });
    const result = await createDemoIssue({ payload: undefined, ...projectContext });
    expect(result.error).toMatch('NQ-1: No permission to delete');
    expect(
      requestJira.mock.calls.some(
        ([path, o]) => path === '/rest/api/3/issue' && o?.method === 'POST',
      ),
    ).toBe(false);
  });
});

describe('generateScenarioLog', () => {
  it('같은 시드면 같은 로그, 모르는 시나리오는 고를 수 있는 목록과 함께 오류', async () => {
    const a = await generateScenarioLog({ payload: { scenarioId: 'frl-black', seed: '7' } });
    const b = await generateScenarioLog({ payload: { scenarioId: 'frl-black', seed: 7 } });
    expect(a.text).toBe(b.text);
    expect(a).toMatchObject({ scenarioId: 'frl-black', seed: 7 });
    expect(a.scenarios).toBe(SCENARIO_CATALOG);
    expect((await generateScenarioLog({ payload: { scenarioId: 'nope' } })).error).toMatch(
      'frl-fallback',
    );
  });
});

describe('validateClaim', () => {
  it('주장이 없으면 일부러 틀린 주장을 만들어 막는다', async () => {
    const result = await validateClaim({ payload: { text: demoLog } });
    expect(result.injected).toBe(true);
    expect(result.validation.passed).toBe(false);
    expect(result.validation.blockedClaims[0].reasons.join(' ')).toMatch('Phantom line citation');
    expect(result.validation.hits).toBeUndefined();
  });

  it('로그에 있는 줄을 인용한 조심스러운 주장은 통과한다', async () => {
    const result = await validateClaim({
      payload: {
        text: demoLog,
        claim: 'L8 shows FRL training failed; a cable issue is a candidate.',
      },
    });
    expect(result.injected).toBe(false);
    expect(result.validation.blockedClaims).toEqual([]);
  });

  it('빈 로그면 오류', async () => {
    expect((await validateClaim({ payload: { text: ' ' } })).error).toBe(
      'Paste a log or pick a sample.',
    );
  });
});

describe('getTrackedCases', () => {
  it('프로젝트 컨텍스트가 없으면 오류', async () => {
    expect((await getTrackedCases({ context: {} })).error).toMatch('Could not find the project');
  });

  it('display-evidence 이슈를 판정 기록 요약과 함께 한 번의 검색으로 돌려준다', async () => {
    requestJira.mockImplementation(async (path) => {
      if (path.includes('serverInfo')) return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({
        issues: [
          {
            key: 'NQ-9',
            fields: {
              summary: '[HDMI R4] Link',
              status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
              assignee: { displayName: 'Dana' },
              updated: '2026-12-05T10:00:00.000+0000',
            },
            properties: {
              'hdmi-verdict': {
                records: [
                  { at: '2026-12-04T01:00:00Z', decision: 'new', team: 'Display Link Team' },
                  { at: '2026-12-05T01:00:00Z', decision: 'add', team: null },
                ],
                outcomes: [{ at: '2026-12-05T02:00:00Z', outcome: 'confirmed' }],
              },
            },
          },
          {
            key: 'NQ-3',
            fields: { summary: 'old', status: { name: 'Done', statusCategory: { key: 'done' } } },
          },
        ],
      });
    });

    const { items } = await getTrackedCases(projectContext);
    const search = requestJira.mock.calls.find(([path]) => path.includes('/search/jql'));
    const body = JSON.parse(search[1].body);
    expect(body.jql).toBe('project = "NQ" AND labels = "display-evidence" ORDER BY updated DESC');
    expect(body).toMatchObject({ maxResults: 10, properties: ['hdmi-verdict'] });

    expect(items[0]).toMatchObject({
      key: 'NQ-9',
      url: 'https://x.atlassian.net/browse/NQ-9',
      status: 'In Progress',
      done: false,
      assignee: 'Dana',
      reproCount: 2,
      team: 'Display Link Team',
      lastDecision: { decision: 'add' },
      lastOutcome: { outcome: 'confirmed', label: 'Confirmed (reproduced, cause is right)' },
    });
    expect(items[1]).toMatchObject({
      key: 'NQ-3',
      done: true,
      reproCount: 0,
      team: null,
      lastOutcome: null,
    });
  });

  it('검색이 실패하면 오류 문장을 돌려준다', async () => {
    requestJira.mockImplementation(async (path) =>
      path.includes('serverInfo')
        ? ok({ baseUrl: 'https://x.atlassian.net' })
        : { ok: false, status: 400, json: async () => ({ errorMessages: ['bad jql'] }) },
    );
    expect((await getTrackedCases(projectContext)).error).toMatch(
      'Could not search the tracked cases',
    );
  });
});
