import { analyzeLog as runAnalysis } from '../src/core/analysis';
import {
  CAUSE_CONFIRMED_LABEL,
  CAUSE_LABEL,
  NEW_CAUSE_OPTION,
} from '../src/core/constant/knowledge';
import {
  ANALYSIS_PROPERTY,
  CAUSE_PROPERTY,
  RESOLUTION_PROPERTY,
} from '../src/core/constant/storage';
import {
  buildResolution,
  contextOf,
  initialRootCauseDraft,
  readResolution,
  sanitizeRootCauseInput,
  summarizeCauseImpact,
  summarizeKnownCauses,
} from '../src/core/gate/knowledge';
import { sampleById } from '../src/data/samples';
import { seedCauses, seedIssues, seedResolution } from '../src/demo/seed';
import {
  confirmRootCause,
  findKnownCauses,
  listKnownCauses,
  readKnowledge,
} from '../src/flows/knowledge';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const notFound = { ok: false, status: 404, json: async () => ({}) };

const stored = {
  hits: [
    { id: 'R4', stage: 'link' },
    { id: 'R3', stage: 'link' },
  ],
  header: {
    source: 'Laptop-Wren14',
    sink: 'Monitor-Kite27',
    sink_fw: '1.08',
    cable: 'HDMI 2.1 (unverified)',
    customer: 'Bluefin Retail',
  },
};

const caseOf = (key, resolution, assignee = null) => ({
  key,
  url: `https://x/browse/${key}`,
  assignee,
  resolution: readResolution(resolution),
});

const resolutionOf = (causeKey, header, extra = {}) =>
  buildResolution({
    cause: { key: causeKey, title: `Cause ${causeKey}`, category: 'cable' },
    countermeasure: `Fix for ${causeKey}`,
    verified: true,
    stored: { hits: [{ id: 'R4', stage: 'link' }], header },
    at: '2026-12-01T00:00:00.000Z',
    ...extra,
  });

describe('지식 그래프 순수 함수', () => {
  it('머리줄에서 모델·펌웨어·케이블·회사만 꺼낸다', () => {
    expect(contextOf({ ...stored.header, port: 'HDMI1', symptom: 'x' })).toEqual({
      source: 'Laptop-Wren14',
      sourceFw: null,
      sink: 'Monitor-Kite27',
      sinkFw: '1.08',
      cable: 'HDMI 2.1 (unverified)',
      customer: 'Bluefin Retail',
    });
  });

  it('원인 확정 입력: 대책이 필요하고, 새 원인은 제목과 분류가 맞아야 한다', () => {
    expect(sanitizeRootCauseInput({ causeKey: 'nq-9' }).error).toMatch('Describe the fix');
    expect(sanitizeRootCauseInput({ countermeasure: 'x' }).error).toMatch('Pick a known cause');
    expect(
      sanitizeRootCauseInput({ countermeasure: 'x', newCause: { title: 't', category: 'bad' } })
        .error,
    ).toMatch('category');
    expect(
      sanitizeRootCauseInput({ causeKey: ' nq-9 ', countermeasure: '  a\n b ', verified: 'yes' }),
    ).toEqual({ causeKey: 'NQ-9', countermeasure: 'a b', verified: false });
    expect(
      sanitizeRootCauseInput({
        countermeasure: 'swap',
        verified: true,
        newCause: { title: 'Cable', category: 'cable' },
      }),
    ).toEqual({
      newCause: { title: 'Cable', category: 'cable' },
      countermeasure: 'swap',
      verified: true,
    });
  });

  it('원인 확정 기록은 저장된 분석에서 단계·규칙·기기 정보를 읽는다', () => {
    const r = buildResolution({
      cause: { key: 'NQ-1', title: 'Kite firmware', category: 'sink-firmware' },
      countermeasure: 'fw 1.09',
      verified: true,
      stored,
      accountId: 'u1',
      at: 't',
    });
    expect(r).toMatchObject({
      version: 1,
      causeKey: 'NQ-1',
      stage: 'link',
      rules: ['R4', 'R3'],
      context: { sink: 'Monitor-Kite27', sinkFw: '1.08', customer: 'Bluefin Retail' },
      actor: 'u1',
    });
    expect(readResolution({ foo: 1 })).toBeNull();
    expect(readResolution({ ...r, category: 'zzz' }).category).toBe('unknown');
  });

  it('RootCause 초기 상태: 이미 원인이 기록된 티켓은 대책·검증 여부를 채우고 삭제된 원인 키는 안전하게 대체한다', () => {
    expect(initialRootCauseDraft()).toEqual({
      choice: null,
      title: '',
      category: null,
      fix: '',
      verified: false,
    });
    const r = buildResolution({
      cause: { key: 'NQ-1', title: 'Kite firmware', category: 'sink-firmware' },
      countermeasure: 'fw 1.09',
      verified: false,
      stored,
    });
    // 목록 로드 전에도 기존 대책과 검증 여부를 채워 둔다
    expect(initialRootCauseDraft(r)).toEqual({
      choice: 'NQ-1',
      title: '',
      category: null,
      fix: 'fw 1.09',
      verified: false,
    });
    // 기존 원인 티켓이 목록에 있으면 그대로 유지
    expect(
      initialRootCauseDraft({ ...r, verified: true }, [
        { key: 'NQ-2', title: 'Cable' },
        { key: 'NQ-1', title: 'Kite firmware' },
      ]),
    ).toEqual({
      choice: 'NQ-1',
      title: '',
      category: null,
      fix: 'fw 1.09',
      verified: true,
    });
    // 기존 원인 티켓이 삭제되었고 다른 원인 목록이 있으면 첫 번째 항목으로 이동
    expect(initialRootCauseDraft(r, [{ key: 'NQ-2', title: 'Cable' }])).toEqual({
      choice: 'NQ-2',
      title: '',
      category: null,
      fix: 'fw 1.09',
      verified: false,
    });
    // 원인 목록이 비어 있으면 새 원인 만들기로 전환하고 이전 제목·분류를 채워 준다
    expect(initialRootCauseDraft(r, [])).toEqual({
      choice: NEW_CAUSE_OPTION,
      title: 'Kite firmware',
      category: 'sink-firmware',
      fix: 'fw 1.09',
      verified: false,
    });
  });

  it('원인별로 묶고, 지금 로그와 겹치는 원인을 앞에, 같은 모델·펌웨어 몰림이면 경고', () => {
    const kite = { sink: 'Monitor-Kite27', sink_fw: '1.08', customer: 'Bluefin Retail' };
    const cases = [
      caseOf('NQ-10', resolutionOf('NQ-2', { sink: 'TV-Heron65', cable: 'HDMI 2.0' })),
      caseOf('NQ-11', resolutionOf('NQ-2', { sink: 'TV-Heron65' })),
      caseOf('NQ-12', resolutionOf('NQ-2', { sink: 'TV-Heron65' })),
      caseOf('NQ-13', resolutionOf('NQ-1', kite), { accountId: 'ann', name: 'Ann' }),
      caseOf(
        'NQ-14',
        resolutionOf('NQ-1', { ...kite, customer: 'Harbor Hotels' }, { verified: false }),
        {
          accountId: 'ann',
          name: 'Ann',
        },
      ),
    ];
    const teams = [{ members: [{ accountId: 'ann', hdmiLoad: 3 }] }];
    const result = summarizeKnownCauses(cases, {
      analysis: { hits: [{ id: 'R4' }] },
      header: stored.header,
      teams,
    });
    expect(result).toMatchObject({ causes: 2, cases: 5 });
    const [first, second] = result.items;
    expect(first).toMatchObject({
      causeKey: 'NQ-1',
      cases: 2,
      verified: 1,
      sameRule: true,
      models: ['Monitor-Kite27'],
      customers: ['Bluefin Retail', 'Harbor Hotels'],
      firmware: { value: '1.08', count: 2, of: 2, sinks: ['Monitor-Kite27'] },
      sameFirmware: true,
      fixedBy: [{ name: 'Ann', count: 2, hdmiLoad: 3 }],
    });
    expect(first.matches).toEqual(['same sink model', 'same sink firmware', 'same customer']);
    expect(first.countermeasure).toBe('Fix for NQ-1');
    expect(second).toMatchObject({ causeKey: 'NQ-2', cases: 3, firmware: null, matches: [] });
  });

  it('펌웨어 번호가 같아도 모델이 다르면 같은 펌웨어로 보지 않는다', () => {
    const cases = ['NQ-20', 'NQ-21'].map((key) =>
      caseOf(key, resolutionOf('NQ-3', { sink: 'TV-Heron65', sink_fw: '1.08' })),
    );
    const [item] = summarizeKnownCauses(cases, { header: stored.header }).items;
    expect(item.firmware.value).toBe('1.08');
    expect(item.sameFirmware).toBe(false);
    expect(item.matches).toEqual([]);
  });

  it('데모 시드: frl-fallback 샘플에는 Kite27 펌웨어 1.08 원인이 맨 앞에 경고와 함께 나온다', () => {
    const analysis = runAnalysis(sampleById('frl-fallback').text);
    const causeKeys = Object.fromEntries(
      seedCauses().map((c, i) => [
        c.id,
        { key: `NQ-${i + 1}`, title: c.title, category: c.category },
      ]),
    );
    const cases = seedIssues()
      .filter((i) => i.cause && i.stage === analysis.hits[0].stage)
      .map((issue, n) =>
        caseOf(`NQ-${100 + n}`, seedResolution(issue, causeKeys[issue.cause], `2026-11-${10 + n}`)),
      );
    const [top] = summarizeKnownCauses(cases, { analysis, header: analysis.header }).items;
    expect(top).toMatchObject({
      title: 'Monitor-Kite27 firmware 1.08 FRL retraining timing',
      category: 'sink-firmware',
      cases: 2,
      sameFirmware: true,
      customers: ['Pinecrest Schools', 'Bluefin Retail'],
    });
  });
});

describe('지식 그래프 흐름', () => {
  const writes = (pattern, method = 'PUT') =>
    requestJira.mock.calls
      .filter(([path, o]) => pattern.test(path) && o?.method === method)
      .map(([path, o]) => ({ path, body: JSON.parse(o.body) }));

  const routes = ({ analysis = stored, cause = null, previous = null } = {}) =>
    requestJira.mockImplementation(async (path, options = {}) => {
      const method = options.method ?? 'GET';
      if (method === 'GET' && path === `/rest/api/3/issue/NQ-5/properties/${ANALYSIS_PROPERTY}`)
        return analysis ? ok({ value: analysis }) : notFound;
      if (method === 'GET' && path === `/rest/api/3/issue/NQ-5/properties/${RESOLUTION_PROPERTY}`)
        return previous ? ok({ value: previous }) : notFound;
      if (method === 'GET' && path === `/rest/api/3/issue/NQ-7/properties/${CAUSE_PROPERTY}`)
        return cause ? ok({ value: cause }) : notFound;
      if (path === '/rest/api/3/issue/createmeta/NQ/issuetypes')
        return ok({ issueTypes: [{ id: '1', name: 'Bug' }] });
      if (path === '/rest/api/3/issue/createmeta/NQ/issuetypes/1')
        return ok({ fields: [{ fieldId: 'labels' }] });
      if (path === '/rest/api/3/issue' && method === 'POST') return ok({ key: 'NQ-8' }, 201);
      if (path === '/rest/api/3/issueLinkType')
        return ok({ issueLinkTypes: [{ name: 'Relates' }] });
      if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({});
    });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('새 원인: 원인 노드를 만들고 원인 확정·라벨·링크·코멘트를 남긴다', async () => {
    routes();
    const result = await confirmRootCause({
      projectKey: 'NQ',
      issueKey: 'NQ-5',
      input: {
        newCause: { title: 'Uncertified cable', category: 'cable' },
        countermeasure: 'Certified cable',
        verified: true,
      },
      accountId: 'u1',
    });
    expect(result.warnings).toEqual([]);
    expect(result.cause).toMatchObject({
      key: 'NQ-8',
      created: true,
      url: 'https://x.atlassian.net/browse/NQ-8',
    });
    const createdIssue = writes(/\/issue$/, 'POST')[0].body.fields;
    expect(createdIssue.summary).toBe('[HDMI cause] Uncertified cable');
    expect(createdIssue.labels).toEqual([CAUSE_LABEL]);
    expect(writes(new RegExp(`NQ-8/properties/${CAUSE_PROPERTY}$`))[0].body).toEqual({
      version: 1,
      title: 'Uncertified cable',
      category: 'cable',
    });
    expect(writes(new RegExp(`NQ-5/properties/${RESOLUTION_PROPERTY}$`))[0].body).toMatchObject({
      causeKey: 'NQ-8',
      verified: true,
      stage: 'link',
      context: { sink: 'Monitor-Kite27' },
    });
    expect(writes(/\/issue\/NQ-5$/)[0].body).toEqual({
      update: { labels: [{ add: CAUSE_CONFIRMED_LABEL }] },
    });
    expect(writes(/issueLink$/, 'POST')[0].body).toEqual({
      type: { name: 'Relates' },
      inwardIssue: { key: 'NQ-5' },
      outwardIssue: { key: 'NQ-8' },
    });
    expect(writes(/NQ-5\/comment$/, 'POST')).toHaveLength(1);
  });

  it('기존 원인: 원인 노드인지 확인하고, 이미 같은 원인으로 링크돼 있으면 다시 링크하지 않는다', async () => {
    routes({
      cause: { version: 1, title: 'Kite firmware', category: 'sink-firmware' },
      previous: { causeKey: 'NQ-7', causeTitle: 'Kite firmware' },
    });
    const result = await confirmRootCause({
      projectKey: 'NQ',
      issueKey: 'NQ-5',
      input: { causeKey: 'nq-7', countermeasure: 'fw 1.09' },
    });
    expect(result.cause).toMatchObject({ key: 'NQ-7', created: false, category: 'sink-firmware' });
    expect(writes(/\/issue$/, 'POST')).toHaveLength(0);
    expect(writes(/issueLink$/, 'POST')).toHaveLength(0);
    expect(result.resolution).toMatchObject({ causeKey: 'NQ-7', verified: false });
  });

  it('원인 노드가 아니거나 다른 프로젝트면 거절, 분석이 없으면 거절', async () => {
    routes();
    const base = { projectKey: 'NQ', issueKey: 'NQ-5' };
    expect(
      (await confirmRootCause({ ...base, input: { causeKey: 'NQ-7', countermeasure: 'x' } })).error,
    ).toMatch('not a known cause');
    expect(
      (await confirmRootCause({ ...base, input: { causeKey: 'AB-7', countermeasure: 'x' } })).error,
    ).toMatch('from this project');
    routes({ analysis: null });
    expect(
      (await confirmRootCause({ ...base, input: { causeKey: 'NQ-7', countermeasure: 'x' } })).error,
    ).toMatch('no HDMI analysis');
    expect(writes(/properties/)).toHaveLength(0);
  });

  it('라벨·링크가 실패해도 저장은 끝내고 경고로 알린다', async () => {
    routes({ cause: { version: 1, title: 'Kite', category: 'sink-firmware' } });
    const base = requestJira.getMockImplementation();
    requestJira.mockImplementation(async (path, options = {}) => {
      if (path === '/rest/api/3/issue/NQ-5' && options.method === 'PUT')
        return { ok: false, status: 400, json: async () => ({ errorMessages: ['no labels'] }) };
      if (path === '/rest/api/3/issueLinkType') return { ok: false, status: 500 };
      return base(path, options);
    });
    const result = await confirmRootCause({
      projectKey: 'NQ',
      issueKey: 'NQ-5',
      input: { causeKey: 'NQ-7', countermeasure: 'x' },
    });
    expect(result.error).toBeUndefined();
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toMatch('will not see this one as a known cause');
  });

  it('판정 게이트: 원인 확정 라벨과 단계 라벨로 찾고 원인 확정 속성을 같이 받는다', async () => {
    requestJira.mockImplementation(async (path) => {
      if (path === '/rest/api/3/search/jql')
        return ok({
          isLast: true,
          issues: [
            {
              key: 'NQ-13',
              fields: { assignee: { accountId: 'ann', displayName: 'Ann' } },
              properties: { [RESOLUTION_PROPERTY]: resolutionOf('NQ-1', stored.header) },
            },
            { key: 'NQ-14', fields: {}, properties: {} },
          ],
        });
      if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({});
    });
    const analysis = runAnalysis(sampleById('frl-fallback').text);
    const known = await findKnownCauses(analysis, 'NQ');
    const search = JSON.parse(
      requestJira.mock.calls.find(([p]) => p === '/rest/api/3/search/jql')[1].body,
    );
    expect(search.jql).toBe(
      `project = "NQ" AND labels = "${CAUSE_CONFIRMED_LABEL}" AND labels = "stage-link" ORDER BY updated DESC`,
    );
    expect(search.properties).toEqual([RESOLUTION_PROPERTY]);
    expect(known).toMatchObject({ causes: 1, cases: 1, more: false, note: null });
    expect(known.items[0]).toMatchObject({
      causeKey: 'NQ-1',
      causeUrl: 'https://x.atlassian.net/browse/NQ-1',
      caseLinks: [{ key: 'NQ-13', url: 'https://x.atlassian.net/browse/NQ-13' }],
    });
  });

  it('판정 게이트: 다음 페이지 토큰으로 3페이지까지 읽는다', async () => {
    let page = 0;
    requestJira.mockImplementation(async (path) => {
      if (path === '/rest/api/3/search/jql') {
        page += 1;
        return ok({ issues: [], nextPageToken: `t${page}` });
      }
      return ok({});
    });
    const known = await findKnownCauses(runAnalysis(sampleById('frl-fallback').text), 'NQ');
    const tokens = requestJira.mock.calls
      .filter(([p]) => p === '/rest/api/3/search/jql')
      .map(([, o]) => JSON.parse(o.body).nextPageToken);
    expect(tokens).toEqual([undefined, 't1', 't2']);
    expect(known.more).toBe(true);
  });

  it('판정 게이트: 검색이 실패하면 빈 목록과 안내', async () => {
    requestJira.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) });
    const known = await findKnownCauses(runAnalysis(sampleById('frl-fallback').text), 'NQ');
    expect(known).toMatchObject({ items: [], note: 'Could not load the known causes.' });
  });

  it('원인 노드 목록: 속성의 제목·분류, 없으면 요약에서 제목', async () => {
    requestJira.mockResolvedValue(
      ok({
        issues: [
          {
            key: 'NQ-1',
            fields: { summary: '[HDMI cause] A' },
            properties: { [CAUSE_PROPERTY]: { title: 'A title', category: 'cable' } },
          },
          { key: 'NQ-2', fields: { summary: '[HDMI cause] B' }, properties: {} },
        ],
      }),
    );
    expect(await listKnownCauses('NQ')).toEqual({
      causes: [
        { key: 'NQ-1', title: 'A title', category: 'cable' },
        { key: 'NQ-2', title: 'B', category: 'unknown' },
      ],
    });
  });

  it('원인 티켓 영향 범위 요약: 연결된 사례 수·미해결·해결·검증·모델·펌웨어·고객사를 집계한다', () => {
    const cases = [
      {
        ...caseOf(
          'NQ-10',
          resolutionOf('NQ-1', { sink: 'Monitor-Kite27', sink_fw: '1.08', customer: 'Bluefin' }),
        ),
        summary: '[HDMI R4] Link: fallback',
        done: true,
      },
      {
        ...caseOf(
          'NQ-11',
          resolutionOf(
            'NQ-1',
            { sink: 'Monitor-Kite27', sink_fw: '1.08', customer: 'Harbor' },
            { verified: false, countermeasure: 'Testing 1.09' },
          ),
        ),
        summary: '[HDMI R4] Link: fallback 2',
        done: false,
      },
      {
        ...caseOf('NQ-12', resolutionOf('NQ-2', { sink: 'TV-Heron65', customer: 'Other' })),
        done: true,
      },
    ];
    const impact = summarizeCauseImpact('NQ-1', cases);
    expect(impact).toMatchObject({
      total: 2,
      open: 1,
      resolved: 1,
      verified: 1,
      models: ['Monitor-Kite27'],
      firmwares: ['1.08'],
      customers: ['Bluefin', 'Harbor'],
      firmware: { value: '1.08', count: 2, of: 2, sinks: ['Monitor-Kite27'] },
    });
    expect(impact.cases.map((c) => c.key)).toEqual(['NQ-10', 'NQ-11']);
  });

  it('원인 티켓 readKnowledge 는 프로젝트의 연결된 사례를 읽어 impact 를 돌려준다', async () => {
    requestJira.mockImplementation(async (path) => {
      if (path.endsWith(`/properties/${RESOLUTION_PROPERTY}`)) return notFound;
      if (path.endsWith(`/properties/${CAUSE_PROPERTY}`))
        return ok({ value: { version: 1, title: 'Kite fw 1.08', category: 'sink-firmware' } });
      if (path === '/rest/api/3/search/jql')
        return ok({
          isLast: true,
          issues: [
            {
              key: 'NQ-13',
              fields: {
                summary: '[HDMI R4] Link',
                status: { statusCategory: { key: 'done' } },
              },
              properties: { [RESOLUTION_PROPERTY]: resolutionOf('NQ-1', stored.header) },
            },
          ],
        });
      if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({});
    });
    const knowledge = await readKnowledge('NQ-1', 'NQ');
    expect(knowledge.cause).toEqual({ title: 'Kite fw 1.08', category: 'sink-firmware' });
    expect(knowledge.impact).toMatchObject({ total: 1, open: 0, resolved: 1, verified: 1 });
  });

  it('confirmRootCause 에서 markDone 이 true 면 완료 전환을 함께 실행한다', async () => {
    requestJira.mockImplementation(async (path, options = {}) => {
      if (path === `/rest/api/3/issue/NQ-10/properties/${ANALYSIS_PROPERTY}`)
        return ok({ value: stored });
      if (path === `/rest/api/3/issue/NQ-10/properties/${RESOLUTION_PROPERTY}` && !options.method)
        return notFound;
      if (path === `/rest/api/3/issue/NQ-1/properties/${CAUSE_PROPERTY}`)
        return ok({ value: { version: 1, title: 'Kite fw 1.08', category: 'sink-firmware' } });
      if (path === '/rest/api/3/issueLinkType')
        return ok({ issueLinkTypes: [{ name: 'Relates' }] });
      if (path === '/rest/api/3/issue/NQ-10/transitions' && !options.method)
        return ok({ transitions: [{ id: '31', to: { statusCategory: { key: 'done' } } }] });
      if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
      return ok({});
    });
    const result = await confirmRootCause({
      projectKey: 'NQ',
      issueKey: 'NQ-10',
      input: {
        causeKey: 'NQ-1',
        countermeasure: 'Updated to 1.09',
        verified: true,
        markDone: true,
      },
      accountId: 'u1',
    });
    expect(result.movedToDone).toBe(true);
    expect(result.warnings).toEqual([]);
    const transitionPost = requestJira.mock.calls.find(
      ([p, o]) => p === '/rest/api/3/issue/NQ-10/transitions' && o?.method === 'POST',
    );
    expect(JSON.parse(transitionPost[1].body)).toEqual({ transition: { id: '31' } });
  });
});
