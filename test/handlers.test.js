import {
  analyzeLog,
  countDemoTickets,
  deleteDemoTickets,
  createTicket,
  analyzeIssueLog,
  getIssueAnalysis,
  getSamples,
  loadDemoHistory,
  loadSampleAnalysis,
} from '../src/resolvers/handlers';
import { STORED_VERSION, toStoredAnalysis } from '../src/flows/tickets';
import { STORED_LOG_CHARS } from '../src/core/constant/storage';
import { analyzeAndValidate, analyzeLog as runAnalysis } from '../src/core/analysis';
import { synthesizeEdidHex } from '../src/core/analysis/edid';
import { sampleById } from '../src/data/samples';
import { pcReport } from './fixtures/pcReport';

jest.mock('@forge/api', () => require('./forgeApiMock'));

jest.mock('../src/flows/runGate', () => ({
  ...jest.requireActual('../src/flows/runGate'),
  confirmGate: jest.fn(),
}));

const { confirmGate } = jest.requireMock('../src/flows/runGate');
/** 서버 판정 게이트 목: 기본은 사람이 고른 결정을 그대로 권고합니다. */
const serverGate = (decision) => ({
  recommendation: { decision, teamId: 't1' },
  teams: [{ id: 't1', name: 'Display Team' }],
});

/** 팀원(accountIds)이 있는 판정 게이트 목 */
const serverGateWith = (accountIds) => ({
  ...serverGate('new'),
  teams: [
    {
      id: 't1',
      name: 'Display Team',
      members: accountIds.map((accountId) => ({ accountId, name: accountId })),
    },
  ],
});

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });

const projectContext = { context: { extension: { project: { key: 'NQ' } } } };
const issueContext = { context: { extension: { issue: { key: 'NQ-1' } } } };
const demoLog = sampleById('frl-fallback').text;
const normalLog = sampleById('normal').text;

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
  confirmGate.mockImplementation(async ({ chosen }) => ({ gate: serverGate(chosen) }));
});

describe('getSamples', () => {
  it('샘플 6종을 돌려준다', async () => {
    const { samples } = await getSamples();
    expect(samples.map((s) => s.id)).toEqual([
      'frl-fallback',
      'frl-black',
      'edid-fail',
      'hpd-storm',
      'pc-driver-reset',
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

describe('analyzeLog: 줄바꿈이 사라진 로그', () => {
  it('한 줄로 붙은 로그도 이벤트 줄로 되돌려 분석한다', async () => {
    const flat = demoLog.split('\n').join(' ');
    const result = await analyzeLog({ payload: { text: flat } });
    expect(result.analysis.verdict).toBe('issue');
  });
});

describe('analyzeLog: EDID 만 넣은 경우', () => {
  it('디스플레이 정보와 모드별 가능 여부를 돌려준다 (로그 분석 없음)', async () => {
    const hex = synthesizeEdidHex();
    for (const text of [hex, `# edid=${hex}`]) {
      const result = await analyzeLog({ payload: { text } });
      expect(result.analysis).toBeUndefined();
      expect(result.edidOnly.edid).toMatchObject({ checksumOk: true });
      expect(result.edidOnly.modes.length).toBeGreaterThan(0);
      expect(result.edidOnly.sinkSpec.label).toEqual(expect.any(String));
    }
  });

  it('EDID도 이벤트도 없는 PC 리포트는 읽을 정보가 없다고 알려 준다', async () => {
    const header = '# capture=pc-windows sink=Kite27 port=HDMI';
    const result = await analyzeLog({ payload: { text: header } });
    expect(result.analysis).toBeUndefined();
    expect(result.error).toMatch('no display details or events');
  });

  it('이벤트 없는 PC 리포트는 PC·디스플레이 사양을 함께 돌려준다', async () => {
    const result = await analyzeLog({ payload: { text: pcReport() } });
    expect(result.analysis).toBeUndefined();
    expect(result.edidOnly.specs).toMatchObject({
      capture: 'pc-windows',
      sink: 'LG HDR 4K',
      mode: '3840x2160@60',
    });
    expect(result.edidOnly.specs.edid).toBeUndefined();
  });

  it('EDID 머리가 아닌 hex 덩어리는 머리 오류로 보여준다', async () => {
    const result = await analyzeLog({ payload: { text: 'ab'.repeat(128) } });
    expect(result.edidOnly.edid.validHeader).toBe(false);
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
    expect(fields.labels).toContain('hdmi-demo-sample');

    const [ownerPath, ownerOptions] = requestJira.mock.calls[4];
    expect(ownerPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-demo-owner');
    expect(JSON.parse(ownerOptions.body)).toEqual({
      owner: 'hdmi-log-analyzer',
      version: 1,
      projectKey: 'NQ',
      managed: true,
      kind: 'sample',
    });

    const [propPath, propOptions] = requestJira.mock.calls[5];
    expect(propPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-analysis');
    const stored = JSON.parse(propOptions.body);
    expect(stored).toMatchObject({
      version: STORED_VERSION,
      verdict: 'issue',
      log: demoLog,
      logTruncated: false,
    });
    expect(stored.hits[0].id).toBe('R4');

    const [verdictPath, verdictOptions] = requestJira.mock.calls[6];
    expect(verdictPath).toBe('/rest/api/3/issue/NQ-9/properties/hdmi-verdict');
    const verdict = JSON.parse(verdictOptions.body);
    expect(verdict.records).toHaveLength(1);
    expect(verdict.records[0]).toMatchObject({
      decision: 'new',
      ruleRecommended: 'new',
      rules: ['R4'],
    });
  });

  it('내장 샘플을 수정한 사용자 로그 티켓에는 데모 라벨을 붙이지 않는다', async () => {
    mockCreateFlow();
    const userLog = `${demoLog}\n09:14:04.000 SNK VIDEO state=ON mode=1920x1080@60`;
    await createTicket({ payload: { text: userLog }, ...projectContext });
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.labels).not.toContain('hdmi-demo-sample');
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
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) });

    const result = await createTicket({ payload: { text: demoLog }, ...projectContext });
    expect(result.key).toBe('NQ-10');
    expect(result.warnings.at(-1)).toMatch('Could not save the data');
  });

  it('assigneeId 가 있으면 담당자를 지정하고, Jira 가 거절하면 미배정으로 재시도 후 경고한다', async () => {
    confirmGate.mockResolvedValueOnce({ gate: serverGateWith(['acc-ann']) });
    requestJira
      .mockResolvedValueOnce(ok({ issueTypes: [{ id: '1', name: 'Bug' }] }))
      .mockResolvedValueOnce(ok({ fields: [{ fieldId: 'labels' }] }))
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ errors: { assignee: 'cannot be assigned' } }),
      })
      .mockResolvedValueOnce(ok({ key: 'NQ-11' }, 201))
      .mockResolvedValueOnce(ok({ baseUrl: 'https://x.atlassian.net' }))
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({}));

    const result = await createTicket({
      payload: { text: demoLog, assigneeId: 'acc-ann' },
      ...projectContext,
    });
    expect(result.key).toBe('NQ-11');
    const posts = requestJira.mock.calls.filter(
      ([path, o]) => path === '/rest/api/3/issue' && o?.method === 'POST',
    );
    expect(JSON.parse(posts[0][1].body).fields.assignee).toEqual({ accountId: 'acc-ann' });
    expect(JSON.parse(posts[1][1].body).fields.assignee).toBeUndefined();
    expect(result.warnings).toContain(
      'Could not assign the ticket to the selected person, so it was created unassigned.',
    );
  });
});

describe('createTicket 담당자 검증', () => {
  const assigneeOfCreate = () => {
    const post = requestJira.mock.calls.find(
      ([path, o]) => path === '/rest/api/3/issue' && o?.method === 'POST',
    );
    return JSON.parse(post[1].body).fields.assignee;
  };

  it('팀원이 아닌 accountId 는 서버가 버리고 미배정으로 만든다', async () => {
    confirmGate.mockResolvedValueOnce({ gate: serverGateWith(['acc-ann']) });
    mockCreateFlow();
    const result = await createTicket({
      payload: { text: demoLog, assigneeId: 'acc-stranger' },
      ...projectContext,
    });
    expect(result.key).toBeDefined();
    expect(assigneeOfCreate()).toBeUndefined();
    expect(result.warnings.join(' ')).toMatch('left unassigned');
  });

  it('팀 정보가 없으면 미배정으로 만든다', async () => {
    confirmGate.mockResolvedValueOnce({ gate: serverGateWith([]) });
    mockCreateFlow();
    const result = await createTicket({
      payload: { text: demoLog, assigneeId: 'acc-ann' },
      ...projectContext,
    });
    expect(assigneeOfCreate()).toBeUndefined();
    expect(result.warnings.join(' ')).toMatch('left unassigned');
  });

  it('팀원이면 그대로 배정한다', async () => {
    confirmGate.mockResolvedValueOnce({ gate: serverGateWith(['acc-ann']) });
    mockCreateFlow();
    const result = await createTicket({
      payload: { text: demoLog, assigneeId: 'acc-ann' },
      ...projectContext,
    });
    expect(assigneeOfCreate()).toEqual({ accountId: 'acc-ann' });
    expect(result.warnings.join(' ')).not.toMatch('left unassigned');
  });
});

describe('createTicket: 서버 판정 게이트', () => {
  it('서버가 막으면(권고가 바뀜) 쓰지 않고 새 판정 결과를 돌려준다', async () => {
    const gate = serverGate('add');
    confirmGate.mockResolvedValueOnce({ error: 'The recommended next step is now …', gate });

    const result = await createTicket({ payload: { text: demoLog }, ...projectContext });
    expect(result).toEqual({ error: 'The recommended next step is now …', gate });
    expect(requestJira).not.toHaveBeenCalled();
    expect(confirmGate).toHaveBeenCalledWith(
      expect.objectContaining({ chosen: 'new', override: false, projectKey: 'NQ' }),
    );
  });

  it('빈 로그면 판정 게이트를 돌리지 않는다', async () => {
    const result = await createTicket({ payload: { text: ' ' }, ...projectContext });
    expect(result.error).toMatch('Paste a log');
    expect(confirmGate).not.toHaveBeenCalled();
  });

  it('판정 기록은 화면이 보낸 값이 아니라 서버 권고로 남긴다 (권고를 바꾼 경우)', async () => {
    confirmGate.mockResolvedValueOnce({ gate: serverGate('hold') });
    mockCreateFlow();

    await createTicket({
      payload: { text: demoLog, override: true, gate: { recommended: 'new', teamName: 'Fake' } },
      ...projectContext,
    });
    expect(confirmGate).toHaveBeenCalledWith(expect.objectContaining({ override: true }));
    const [, verdictOptions] = requestJira.mock.calls.find(([path]) =>
      path.endsWith('/properties/hdmi-verdict'),
    );
    expect(JSON.parse(verdictOptions.body).records[0]).toMatchObject({
      decision: 'new',
      recommended: 'hold',
      followedRecommendation: false,
      team: 'Display Team',
    });
  });
});

describe('toStoredAnalysis', () => {
  it('긴 로그는 잘라서 저장하고 32KB 안에 든다', () => {
    const long = `${demoLog}\n${'x'.repeat(50000)}`;
    const stored = toStoredAnalysis(runAnalysis(long), long);
    // 마지막 온전한 줄까지만 남깁니다 (잘린 줄을 이벤트로 읽지 않게).
    expect(stored.log.length).toBeLessThanOrEqual(STORED_LOG_CHARS);
    expect(stored.log.startsWith(demoLog.split('\n')[0])).toBe(true);
    expect(stored.log.endsWith('x')).toBe(false);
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

  it('완료된 이슈인지 함께 돌려준다 (못 읽으면 false)', async () => {
    requestJira.mockImplementation(async (path) => {
      if (path.endsWith('?fields=status'))
        return ok({ fields: { status: { statusCategory: { key: 'done' } } } });
      if (path.includes('/properties/hdmi-analysis')) return ok({ value: { verdict: 'issue' } });
      return { ok: false, status: 404, json: async () => ({}) };
    });
    expect((await getIssueAnalysis(issueContext)).done).toBe(true);

    requestJira.mockImplementation(async (path) => {
      if (path.endsWith('?fields=status'))
        return { ok: false, status: 500, json: async () => ({}) };
      if (path.includes('/properties/hdmi-analysis')) return ok({ value: { verdict: 'issue' } });
      return { ok: false, status: 404, json: async () => ({}) };
    });
    expect((await getIssueAnalysis(issueContext)).done).toBe(false);
  });

  it('저장된 분석 결과가 없으면 null', async () => {
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    const result = await getIssueAnalysis(issueContext);
    expect(result).toMatchObject({ issueKey: 'NQ-1', analysis: null, verdict: null });
    expect(Object.keys(result.outcomes)).toEqual(['confirmed', 'rejected', 'needs-more-data']);
  });
});

describe('loadSampleAnalysis', () => {
  const notFound = { ok: false, status: 404, json: async () => ({}) };

  it('완료된 이슈면 저장 직후 결과에도 done 을 담는다', async () => {
    requestJira
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({ fields: { status: { statusCategory: { key: 'done' } } } }));
    const result = await loadSampleAnalysis({ payload: {}, ...issueContext });
    expect(result.done).toBe(true);
  });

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

describe('이슈 설명·코멘트에 붙인 로그', () => {
  const notFound = { ok: false, status: 404, json: async () => ({}) };
  const adf = (value) => ({
    type: 'doc',
    version: 1,
    content: [{ type: 'codeBlock', content: [{ type: 'text', text: value }] }],
  });
  /** 저장된 분석·판정 기록은 없고, 이슈 설명이 description 인 이슈 */
  const issueWith = (description, { stored = null } = {}) =>
    requestJira.mockImplementation(async (path, options) => {
      if (options?.method) return ok({});
      if (path.includes('/properties/hdmi-analysis'))
        return stored ? ok({ value: stored }) : notFound;
      if (path.includes('/properties/')) return notFound;
      if (path.includes('/comment?')) return ok({ comments: [] });
      if (path.includes('?fields=description'))
        return ok({ fields: { description: adf(description) } });
      return ok({});
    });
  const writes = () => requestJira.mock.calls.filter(([, o]) => o?.method);

  it('분석이 없는 이슈면 설명에서 찾은 로그의 요약만 돌려준다', async () => {
    issueWith(`Black screen after resume.\n${demoLog}`);
    const result = await getIssueAnalysis(issueContext);
    expect(result.analysis).toBeNull();
    expect(result.found).toEqual({ where: 'description', events: expect.any(Number) });
  });

  it('EDID 만 있으면 그렇다고 알려 준다', async () => {
    issueWith(synthesizeEdidHex());
    expect((await getIssueAnalysis(issueContext)).found).toEqual({
      where: 'description',
      edid: true,
    });
  });

  it('설명의 로그를 서버에서 다시 읽어 분석하고 이 이슈에만 저장한다', async () => {
    issueWith(`Black screen after resume.\n${demoLog}`);
    const result = await analyzeIssueLog(issueContext);
    expect(result).toMatchObject({ issueKey: 'NQ-1', analysis: { verdict: 'issue' } });
    expect(result.analysis.sample).toBeUndefined();
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toBe('/rest/api/3/issue/NQ-1/properties/hdmi-analysis');
    expect(JSON.parse(writes()[0][1].body).hits[0].id).toBe('R4');
  });

  it('EDID 만 있으면 저장하지 않고 디스플레이 점검 결과를 돌려준다', async () => {
    issueWith(synthesizeEdidHex());
    const result = await analyzeIssueLog(issueContext);
    expect(result.edidOnly.modes.length).toBeGreaterThan(0);
    expect(writes()).toHaveLength(0);
  });

  it('설명에 붙인 이벤트 없는 PC 리포트는 사양과 함께 디스플레이 점검 결과를 돌려준다', async () => {
    issueWith(`Screen flickers.\n${pcReport()}`);
    const result = await analyzeIssueLog(issueContext);
    expect(result.edidOnly.specs).toMatchObject({
      gpu: 'NVIDIA GeForce RTX 2080 SUPER',
      port: 'HDMI',
    });
    expect(writes()).toHaveLength(0);
  });

  it('이미 분석이 있거나 찾은 것이 없으면 쓰지 않는다', async () => {
    issueWith(demoLog, { stored: { verdict: 'issue' } });
    expect((await analyzeIssueLog(issueContext)).error).toMatch('already has an analysis');
    issueWith('Nothing useful here.');
    expect((await analyzeIssueLog(issueContext)).error).toMatch('No HDMI log or EDID');
    expect(writes()).toHaveLength(0);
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
  const ownedProp = (kind = 'seed', projectKey = 'NQ') => ({
    value: {
      owner: 'hdmi-log-analyzer',
      version: 1,
      projectKey,
      managed: true,
      kind,
    },
  });

  const demoIssue = (key, labels = ['hdmi-demo-seed-v2'], projectKey = 'NQ') => ({
    key,
    fields: { labels, project: { key: projectKey } },
  });

  it('countDemoTickets 는 소유권이 확인된 데모 티켓만 세고 미관리 티켓은 unmanaged 로 알린다', async () => {
    requestJira.mockResolvedValueOnce(
      ok({
        issues: [demoIssue('NQ-1'), demoIssue('NQ-2'), demoIssue('NQ-3')],
      }),
    );
    requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    requestJira.mockResolvedValueOnce(ok(ownedProp('sample')));
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });

    expect(await countDemoTickets(projectContext)).toEqual({ count: 2, unmanaged: 1 });
    const body = JSON.parse(requestJira.mock.calls[0][1].body);
    expect(body.jql).toBe('project = "NQ" AND labels in ("hdmi-demo-seed-v2", "hdmi-demo-sample")');
    expect((await countDemoTickets({ context: {} })).error).toMatch('Could not find the project');
  });

  const deleteResponse = (status) => ({
    ok: false,
    status,
    json: async () => ({ errorMessages: [`HTTP ${status} from Jira`] }),
  });
  const deletes = () => requestJira.mock.calls.filter(([, o]) => o?.method === 'DELETE');

  it('deleteDemoTickets 는 소유권이 확인된 데모 티켓만 지우고, 이미 없는 이슈(404)는 지운 것으로 센다', async () => {
    requestJira.mockResolvedValueOnce(
      ok({
        issues: [demoIssue('NQ-1'), demoIssue('NQ-2')],
      }),
    );
    requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    requestJira.mockResolvedValueOnce(ok(ownedProp('cause')));
    requestJira.mockResolvedValueOnce({ ok: true, status: 204 });
    requestJira.mockResolvedValueOnce(deleteResponse(404));
    expect(await deleteDemoTickets(projectContext)).toEqual({ removed: 2 });
    expect(deletes().map(([path]) => path)).toEqual([
      '/rest/api/3/issue/NQ-1',
      '/rest/api/3/issue/NQ-2',
    ]);
  });

  it('한 번에 다 못 찾았으면 지운 수를 알리고 다시 누르게 한다 (새로 만들지 않음)', async () => {
    requestJira.mockResolvedValueOnce(
      ok({ issues: [demoIssue('NQ-1')], isLast: false, nextPageToken: 't2' }),
    );
    requestJira.mockResolvedValueOnce(
      ok({ issues: [demoIssue('NQ-2')], isLast: false, nextPageToken: 't3' }),
    );
    requestJira.mockResolvedValueOnce(
      ok({ issues: [demoIssue('NQ-3')], isLast: false, nextPageToken: 't4' }),
    );
    requestJira.mockResolvedValueOnce(
      ok({ issues: [demoIssue('NQ-4')], isLast: false, nextPageToken: 't5' }),
    );
    requestJira.mockResolvedValueOnce(
      ok({ issues: [demoIssue('NQ-5')], isLast: false, nextPageToken: 't6' }),
    );
    for (let i = 0; i < 5; i += 1) requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    for (let i = 0; i < 5; i += 1) requestJira.mockResolvedValueOnce({ ok: true, status: 204 });
    const result = await deleteDemoTickets(projectContext);
    expect(result.error).toMatch('Deleted 5 demo ticket(s), but more remain');
  });

  it('소유권 속성이 없거나 타인 소유인 티켓은 삭제하지 않는다', async () => {
    requestJira.mockResolvedValueOnce(
      ok({
        issues: [demoIssue('NQ-1'), demoIssue('NQ-2'), demoIssue('NQ-3')],
      }),
    );
    requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    requestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
    requestJira.mockResolvedValueOnce(
      ok({
        value: {
          owner: 'other-app',
          version: 1,
          projectKey: 'NQ',
          managed: true,
          kind: 'seed',
        },
      }),
    );
    requestJira.mockResolvedValueOnce({ ok: true, status: 204 });

    expect(await deleteDemoTickets(projectContext)).toEqual({ removed: 1, skippedUnmanaged: 2 });
    expect(deletes().map(([path]) => path)).toEqual(['/rest/api/3/issue/NQ-1']);
  });

  it('소유권 조회 실패(권한 오류 등) 시 Fail-Closed 로 전체 삭제를 중단한다', async () => {
    requestJira.mockResolvedValueOnce(
      ok({
        issues: [demoIssue('NQ-1'), demoIssue('NQ-2')],
      }),
    );
    requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    requestJira.mockResolvedValueOnce(deleteResponse(403));

    const result = await deleteDemoTickets(projectContext);
    expect(result.error).toMatch('Could not verify ownership of NQ-2');
    expect(result.error).toMatch('aborted');
    expect(deletes()).toEqual([]);
  });

  it('삭제 권한이 없으면(403) 무엇이 필요한지 알려 준다', async () => {
    requestJira.mockResolvedValueOnce(ok({ issues: [demoIssue('NQ-1')] }));
    requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    requestJira.mockResolvedValueOnce(deleteResponse(403));
    const result = await deleteDemoTickets(projectContext);
    expect(result.error).toMatch('Could not delete 1 of 1 earlier demo ticket(s)');
    expect(result.error).toMatch('"Delete issues" permission');
  });

  it('그 밖의 삭제 실패는 Jira 오류를 그대로 보여 준다', async () => {
    requestJira.mockResolvedValueOnce(ok({ issues: [demoIssue('NQ-1')] }));
    requestJira.mockResolvedValueOnce(ok(ownedProp('seed')));
    requestJira.mockResolvedValueOnce(deleteResponse(400));
    expect((await deleteDemoTickets(projectContext)).error).toMatch('NQ-1: HTTP 400 from Jira');
  });

  it('loadDemoHistory 는 지우지 않는다 (화면이 deleteDemoTickets 를 먼저 부름)', async () => {
    requestJira.mockResolvedValue(ok({}));
    await loadDemoHistory(projectContext);
    expect(deletes()).toEqual([]);
  });
});
