import {
  analyzeHdmiLog,
  createOrAddEvidence,
  findRelatedContext,
  resolveLog,
  resolveProject,
  WRITE_SWITCH,
} from '../src/rovo/actions';
import { SAMPLE_IDS } from '../src/data/samples';
import { ACTION_KEYS } from '../src/core/analysis/solution';
import { synthesizeEdidHex } from '../src/core/analysis/edid';
import { MAX_EDID_HEX_CHARS, MAX_LOG_CHARS } from '../src/core/constant/limits';
import { restoreLineBreaks } from '../src/core/analysis/parser';
import { analyzeAndValidate } from '../src/core/analysis';
import { gateRecordOf } from '../src/core/gate/verdict';
import * as gateFlow from '../src/flows/runGate';
import { sampleById } from '../src/data/samples';
import { pcReport } from './fixtures/pcReport';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const notFound = { ok: false, status: 404, json: async () => ({ errorMessages: ['Not found'] }) };

const demoLog = sampleById('frl-fallback').text;
const ON = { [WRITE_SWITCH]: 'true' };
/** 문제는 있지만 근거가 1줄뿐이라 판정 게이트가 hold 를 권하는 로그 */
const holdLog = [
  '# source=Laptop-Wren14 sink=Monitor-Kite27 port=HDMI1',
  '# symptom="After resuming from sleep the screen flickers, then drops to 1080p"',
  '09:14:01.800 SRC RESUME',
  '09:14:02.120 SNK HPD state=HIGH pwr_5v=HIGH',
].join('\n');
const duplicate = (key) => ({
  key,
  fields: { summary: `${prefix} (HDMI1, 4K120)`, status: { name: 'To Do' } },
});
const prefix = '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure';

/**
 * Jira 응답을 경로·JQL 로 나눕니다. Rovo 테스트는 cloudId 를 주지 않아 Teamwork Graph 는 건너뛰고 JQL 폴백을 씁니다.
 * open: 중복 후보(열린 이슈) 검색 결과, stored: 이슈 속성 hdmi-analysis 값
 */
const jiraRoutes = ({ open = [], known = [], stored = null, project = { id: '10001' } } = {}) =>
  requestJira.mockImplementation(async (path, options) => {
    if (path === '/rest/api/3/serverInfo') return ok({ baseUrl: 'https://x.atlassian.net' });
    if (path.startsWith('/rest/api/3/project/')) return project ? ok(project) : notFound;
    if (path === '/rest/api/3/search/jql') {
      const { jql } = JSON.parse(options.body);
      if (jql.includes('hdmi-cause-confirmed')) return ok({ issues: known });
      return ok({ issues: jql.includes('statusCategory = Done') ? [] : open });
    }
    if (path.endsWith('/properties/hdmi-analysis') && !options?.method)
      return stored ? ok({ value: stored }) : notFound;
    if (path.endsWith('/properties/hdmi-verdict') && !options?.method) return notFound;
    if (path.includes('/issue/createmeta/NQ/issuetypes/'))
      return ok({ fields: [{ fieldId: 'labels' }, { fieldId: 'priority' }] });
    if (path.includes('/issue/createmeta/NQ/issuetypes'))
      return ok({ issueTypes: [{ id: '1', name: 'Bug' }] });
    if (path === '/rest/api/3/issue' && options?.method === 'POST')
      return ok({ key: 'NQ-20', self: '' }, 201);
    if (path.endsWith('/comment') && options?.method === 'POST') return ok({ id: 'c1' }, 201);
    return ok({});
  });

/** 저장된 분석이 없는 이슈 NQ-5 의 설명·최근 코멘트 */
const issueText = ({ description = '', comment = null }) => {
  const fallback = requestJira.getMockImplementation();
  const adf = (value) => ({
    type: 'doc',
    version: 1,
    content: [{ type: 'codeBlock', content: [{ type: 'text', text: value }] }],
  });
  requestJira.mockImplementation(async (path, options) => {
    if (path === '/rest/api/3/issue/NQ-5?fields=description')
      return ok({ fields: { description: adf(description) } });
    if (path.startsWith('/rest/api/3/issue/NQ-5/comment?'))
      return ok({ comments: comment ? [{ body: adf(comment) }] : [] });
    return fallback(path, options);
  });
};

const writes = () =>
  requestJira.mock.calls.filter(([, o]) => o?.method === 'POST' || o?.method === 'PUT');
const jiraWrites = () => writes().filter(([path]) => !path.includes('/search/jql'));

beforeEach(() => {
  jest.resetAllMocks();
  jiraRoutes();
});

describe('restoreLineBreaks', () => {
  it('splits a flattened report that has a header and a single event', () => {
    const flat = '# capture=pc-windows # sink=Monitor-Kite27 port=HDMI 09:14:02.000 SRC RESUME';
    expect(restoreLineBreaks(flat)).toBe(
      '# capture=pc-windows\n# sink=Monitor-Kite27 port=HDMI\n09:14:02.000 SRC RESUME',
    );
  });

  it('splits a flattened header-only report so source and sink lines stay separate', () => {
    const hex = synthesizeEdidHex();
    const flat = `# capture=pc-windows # source=Laptop-Wren14 fw=1.0 # sink=Monitor-Kite27 fw=2.0 # edid=${hex}`;
    expect(restoreLineBreaks(flat)).toBe(
      `# capture=pc-windows\n# source=Laptop-Wren14 fw=1.0\n# sink=Monitor-Kite27 fw=2.0\n# edid=${hex}`,
    );
  });

  it('한 줄로 뭉개진 로그를 이벤트마다 줄바꿈으로 되돌린다', () => {
    const flat = demoLog.replace(/\n/g, ' ');
    expect(restoreLineBreaks(flat)).toBe(demoLog);
  });

  it('이미 여러 줄이거나 이벤트가 하나뿐이면 그대로 둔다', () => {
    expect(restoreLineBreaks(demoLog)).toBe(demoLog);
    expect(restoreLineBreaks('09:14:02.120 SNK HPD state=HIGH')).toBe(
      '09:14:02.120 SNK HPD state=HIGH',
    );
  });
});

describe('resolveLog (입력 고르기와 스스로 고칠 수 있는 오류)', () => {
  it('입력이 없으면 고를 수 있는 sampleId 와 예시를 돌려준다', async () => {
    const result = await resolveLog({});
    expect(result.error).toMatch('No log given');
    expect(result.howToFix.validSampleIds).toEqual(SAMPLE_IDS);
    expect(result.howToFix.examples.length).toBeGreaterThan(0);
  });

  it('모르는 sampleId 는 목록과 함께 다시 부르게 한다', async () => {
    const result = await resolveLog({ sampleId: 'frl-whatever' });
    expect(result.error).toMatch('Unknown sampleId "frl-whatever"');
    expect(result.howToFix.examples).toEqual([{ sampleId: 'frl-fallback' }]);
  });

  it('잘못된 이슈 키 형식은 Jira 를 부르지 않고 형식을 알려준다', async () => {
    const result = await resolveLog({ issueKey: 'issue 12' });
    expect(result.error).toMatch('PROJ-123');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('issueKey 면 저장된 분석의 원본 로그를 쓴다 (지금 보고 있는 이슈가 기본값)', async () => {
    jiraRoutes({ stored: { log: demoLog, logTruncated: false } });
    const result = await resolveLog({ context: { jira: { issueKey: 'nq-5' } } });
    expect(result).toMatchObject({ text: demoLog, source: { kind: 'issue', issueKey: 'NQ-5' } });
  });

  it('분석도 붙인 로그도 없는 이슈면 logText 나 sampleId 를 쓰라고 안내한다', async () => {
    const result = await resolveLog({ issueKey: 'NQ-5' });
    expect(result.error).toMatch('no HDMI log in its description or recent comments');
  });

  it('분석이 없는 이슈면 코멘트에 붙인 로그를 쓴다', async () => {
    issueText({ comment: `Here is the log:\n${demoLog}` });
    const result = await resolveLog({ issueKey: 'NQ-5' });
    expect(result).toMatchObject({
      source: { kind: 'issue', issueKey: 'NQ-5', foundIn: 'comment' },
      logInput: { issueKey: 'NQ-5' },
    });
    expect(result.text).toContain('FRL_TRAIN');
  });

  it('이슈에 EDID 만 있으면 분석은 디스플레이 점검으로, 판정 게이트는 로그를 달라고 한다', async () => {
    issueText({ description: synthesizeEdidHex() });
    const checked = await analyzeHdmiLog({ issueKey: 'NQ-5' });
    expect(checked).toMatchObject({
      source: { kind: 'issue', foundIn: 'description', bytes: 256 },
      edidSummary: expect.any(Object),
    });
    const related = await findRelatedContext({ issueKey: 'NQ-5' });
    expect(related.error).toMatch('only display EDID data');
  });
});

describe('resolveProject', () => {
  it('지금 프로젝트의 id 가 있으면 Jira 를 부르지 않는다', async () => {
    const result = await resolveProject({ context: { jira: { projectKey: 'NQ', projectId: 7 } } });
    expect(result).toEqual({ projectKey: 'NQ', projectId: '7' });
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('없는 프로젝트나 잘못된 키는 다시 부르게 한다', async () => {
    jiraRoutes({ project: null });
    expect((await resolveProject({ projectKey: 'NQ' })).error).toMatch('Could not find project NQ');
    expect((await resolveProject({ projectKey: 'n q' })).error).toMatch('not a Jira project key');
    expect((await resolveProject({})).howToFix.examples).toEqual([{ projectKey: 'PROJ' }]);
  });
});

describe('analyze-hdmi-log', () => {
  it('진단·근거 줄·금지 표현·다음 도구를 구조화해서 돌려주고 쓰지 않는다', async () => {
    const result = await analyzeHdmiLog({ sampleId: 'frl-fallback' });

    expect(result.source).toMatchObject({
      kind: 'sample',
      sampleId: 'frl-fallback',
      simulated: true,
    });
    expect(result.diagnosis).toMatchObject({
      verdict: 'issue',
      primaryRule: { id: 'R4', stage: 'link', stageLabel: 'Link (FRL/TMDS)' },
    });
    expect(result.diagnosis.hypotheses.map((h) => h.kind)).toEqual([
      'rule',
      'pc-blindspot',
      'null-check',
    ]);
    expect(result.diagnosis.situation).toMatchObject({
      summary: expect.stringContaining(
        'the first failure is on line 8 at the Link (FRL/TMDS) stage, matching R4',
      ),
      keyLines: [{ line: 7 }, { line: 8 }, { line: 12 }],
      cannotSee: null,
    });
    expect(result.diagnosis.situation.summary).toContain(
      'Video came on at 1920x1080@60 instead of the requested 3840x2160@120 (line 12).',
    );
    const logLines = sampleById('frl-fallback').text.split('\n');
    result.diagnosis.situation.keyLines.forEach(({ line, raw }) =>
      expect(logLines[line - 1]).toBe(raw),
    );

    // 인용 가능한 줄은 모두 실제 로그의 그 줄과 같다
    const lines = demoLog.split('\n');
    expect(result.guardrails.verifiedEvidenceLines.length).toBeGreaterThan(0);
    for (const e of result.guardrails.verifiedEvidenceLines) expect(lines[e.line - 1]).toBe(e.raw);
    expect(result.guardrails.forbiddenOverclaims).toEqual(
      expect.arrayContaining(['definitely caused by', 'proves that']),
    );
    expect(result.guardrails.instructions[0]).toMatch('Cite only the line numbers');

    expect(result.playbook.suggestedReproSteps.length).toBeGreaterThan(0);
    expect(result.nextRecommendedAction).toMatchObject({
      tool: ACTION_KEYS.context,
      inputs: { sampleId: 'frl-fallback' },
    });
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('화면과 같은 링크 진단·EDID 기능·재현 레시피를 돌려준다', async () => {
    const result = await analyzeHdmiLog({ sampleId: 'frl-fallback' });

    expect(result.edidSummary).toMatchObject({
      modelName: 'Kite27-UHD120',
      maxFrl: '12G×4',
      extensionCount: 1,
    });
    expect(result.edidSummary).toHaveProperty('maxTmdsClockMhz');
    expect(result.edidSummary.hdr).toEqual({
      hdr10: expect.any(Boolean),
      hlg: expect.any(Boolean),
    });

    const { linkDiagnosis } = result;
    expect(linkDiagnosis.requestedMode).toMatchObject({ mode: '3840x2160@120', bpc: 8 });
    expect(linkDiagnosis.requestedMode.pixelClockMhz).toBeGreaterThan(0);
    expect(linkDiagnosis.requestedMode.tmdsGbps).toBeGreaterThan(18);
    expect(linkDiagnosis.sinkCapability.label).toMatch('HDMI 2.1');
    expect(linkDiagnosis.verdict).toEqual(expect.any(String));
    expect(linkDiagnosis.recommendation).toEqual(expect.any(String));
    expect(linkDiagnosis).not.toHaveProperty('alternativePaths');
    expect(linkDiagnosis.topology.cable.badge).toEqual(expect.any(String));
    expect(linkDiagnosis.pinChecks.length).toBeGreaterThan(0);

    expect(result.playbook.labReproRecipe).toHaveLength(5);
  });

  it('소스(PC) 이벤트가 없으면 블라인드 스팟을 표시하고 PC 면죄 표현을 막는다', async () => {
    const snkOnly = [
      '09:00:00.000 SNK HPD state=HIGH',
      '09:00:00.200 SNK EDID_READ result=CHECKSUM_FAIL',
      '09:00:00.400 SNK EDID_READ result=CHECKSUM_FAIL',
      '09:00:00.600 SNK EDID_READ result=TIMEOUT',
    ].join(' '); // 줄바꿈이 사라진 채로 와도 복원
    const result = await analyzeHdmiLog({ logText: snkOnly });
    expect(result.source).toMatchObject({ kind: 'logText', lines: 4 });
    expect(result.guardrails.hasSourceBlindSpot).toBe(true);
    expect(result.guardrails.hostExonerationBlocked).toBe(true);
    expect(result.guardrails.instructions.join(' ')).toMatch('PC/GPU) events are missing');
  });

  it('정상 로그는 티켓을 만들지 말라고 한다', async () => {
    const result = await analyzeHdmiLog({ sampleId: 'normal' });
    expect(result.diagnosis.verdict).toBe('normal');
    expect(result.nextRecommendedAction.tool).toBeNull();
  });

  it('입력 오류는 howToFix 와 함께 돌려준다', async () => {
    expect((await analyzeHdmiLog({ sampleId: 'x' })).howToFix.validSampleIds).toEqual(SAMPLE_IDS);
  });
});

describe('판정 게이트 action 에 EDID 만 넘긴 경우', () => {
  it('logText 나 edidHex 로 와도 로그를 달라고 하고 쓰지 않는다', async () => {
    const hex = synthesizeEdidHex();
    for (const result of [
      await findRelatedContext({ logText: hex, projectKey: 'NQ' }),
      await createOrAddEvidence({ edidHex: hex, projectKey: 'NQ' }, {}),
    ]) {
      expect(result.error).toMatch('Only display EDID data was given');
    }
    expect(requestJira).not.toHaveBeenCalled();
  });
});

describe('diagnosis.situation', () => {
  it('표기만 다른 모드(Hz)는 낮아졌다고 말하지 않는다', async () => {
    const logText =
      '10:00:00 SRC MODE_REQUEST mode=1920x1080@60\n10:00:01 SNK VIDEO state=ON mode=1920x1080@60Hz';
    const { diagnosis } = await analyzeHdmiLog({ logText });
    expect(diagnosis.situation.summary).not.toContain('instead of');
  });

  it('PC 로그면 이 로그로 볼 수 없는 것과 더 물어볼 것을 알려 준다', async () => {
    const logText = pcReport(
      '21:25:00.000 SRC RESUME',
      '21:28:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
      '21:29:10.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
    );
    const { diagnosis } = await analyzeHdmiLog({ logText });
    expect(diagnosis.situation.cannotSee).toMatch('A Windows PC log cannot show');
    expect(diagnosis.situation.askFor.length).toBeGreaterThan(0);
  });

  it('PC 리포트는 화면 켜짐이 없어도 누락이라고 하지 않고 볼 수 없다고 말한다', async () => {
    const logText = pcReport('21:25:00.000 SRC RESUME');
    const { diagnosis } = await analyzeHdmiLog({ logText });
    expect(diagnosis.situation.summary).toContain('cannot show whether video came on');
    expect(diagnosis.situation.summary).not.toContain('VIDEO ON is missing');
  });

  it('정상 연결이면 물어볼 것이 없다', async () => {
    const { diagnosis } = await analyzeHdmiLog({ sampleId: 'normal' });
    expect(diagnosis.situation.summary).toContain(
      'No rule matched. Video came on at 3840x2160@120',
    );
    expect(diagnosis.situation.askFor).toEqual([]);
  });
});

describe('analyze-hdmi-log with edidHex', () => {
  it('EDID 만 받으면 EDID 해석과 모드별 가능 여부를 돌려주고 Jira 를 부르지 않는다', async () => {
    const edidHex = synthesizeEdidHex({
      modelName: 'Kite27-UHD120',
      maxFrl: '12G×4',
      hdr10: true,
      vrrRange: { minHz: 48, maxHz: 120 },
    });
    const result = await analyzeHdmiLog({ edidHex });

    expect(result.source).toEqual({ kind: 'edidHex', bytes: 256 });
    expect(result.edidSummary).toMatchObject({
      modelName: 'Kite27-UHD120',
      maxFrl: '12G×4',
      checksumOk: true,
      extensionBlocks: [{ index: 1, kind: 'CTA-861', checksumOk: true }],
      missingExtensionBlocks: 0,
    });
    expect(result.capability.sinkCapability.label).toMatch('HDMI 2.1');
    const fourK120 = result.capability.modes.find((m) => m.mode === '3840x2160@120');
    expect(fourK120.fits8bpc).toBe(true);
    expect(result.diagnosis).toBeUndefined();
    expect(result.guardrails.instructions[0]).toMatch('cannot tell why a connection failed');
    expect(result.nextRecommendedAction.tool).toBeNull();
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('EDID 와 로그 입력을 같이 주면 고쳐 부르라고 한다', async () => {
    const result = await analyzeHdmiLog({
      edidHex: synthesizeEdidHex(),
      sampleId: 'frl-fallback',
    });
    expect(result.error).toMatch('not both');
    expect(result.howToFix.examples).toEqual(
      expect.arrayContaining([expect.objectContaining({ edidHex: expect.any(String) })]),
    );
  });

  it('PC 리포트에 EDID 만 있으면 머리줄의 기기 정보도 돌려준다', async () => {
    const specs = { capture: 'pc-windows', gpu: 'Test GPU', port: 'HDMI' };
    const report = [
      '# capture=pc-windows',
      '# gpu="Test GPU"',
      '# port=HDMI',
      `# edid=${synthesizeEdidHex()}`,
    ].join('\n');
    expect((await analyzeHdmiLog({ logText: report })).devices).toEqual(specs);
    issueText({ description: report });
    expect((await analyzeHdmiLog({ issueKey: 'NQ-5' })).devices).toEqual(specs);
  });

  it('EDID 만 logText 로 넘겨도 EDID 점검으로 답한다', async () => {
    const result = await analyzeHdmiLog({ logText: synthesizeEdidHex() });
    expect(result.source).toMatchObject({ kind: 'edidHex', bytes: 256 });
    expect(result.edidSummary).toMatchObject({ checksumOk: true });
    expect(result.diagnosis).toBeUndefined();
  });

  it('로그 진단 응답에 오류 위치(첫 실패 줄과 직전 계기)를 담는다', async () => {
    const result = await analyzeHdmiLog({ sampleId: 'frl-fallback' });
    expect(result.diagnosis.errorLocation).toMatchObject({
      line: 8,
      stage: 'link',
      trigger: { label: 'mode request', line: 7, seconds: 0.29 },
    });
  });

  it('EDID 가 아닌 값은 howToFix 와 함께 돌려준다', async () => {
    const result = await analyzeHdmiLog({ edidHex: '00ff12' });
    expect(result.error).toMatch('not an EDID');
    expect(result.howToFix).toBeDefined();
  });

  it('한도를 넘는 edidHex 는 해석하지 않고 고쳐 부르라고 한다', async () => {
    const result = await analyzeHdmiLog({ edidHex: '0'.repeat(MAX_EDID_HEX_CHARS + 2) });
    expect(result.error).toMatch('too long');
    expect(result.howToFix.examples).toEqual([
      expect.objectContaining({ edidHex: expect.any(String) }),
    ]);
  });
});

describe('logText 길이 한도', () => {
  it('한도 안의 로그는 그대로 쓰고 잘렸다고 하지 않는다', async () => {
    const log = await resolveLog({ logText: demoLog });
    expect(log.text).toBe(demoLog.trim());
    expect(log.source.truncated).toBeUndefined();
  });

  it('한도를 넘는 로그는 앞부분만 읽고 잘렸다고 알린다', async () => {
    const line = '09:00:00.000 SNK HPD state=HIGH ';
    const logText = line.repeat(Math.ceil(MAX_LOG_CHARS / line.length) + 10);
    const log = await resolveLog({ logText });
    expect(log.text.length).toBeLessThanOrEqual(MAX_LOG_CHARS);
    expect(log.source).toMatchObject({ kind: 'logText', truncated: true, maxChars: MAX_LOG_CHARS });
  });
});

describe('find-related-context', () => {
  it('열린 중복이 있으면 근거 추가를 다음 단계로 안내하고 쓰지 않는다', async () => {
    jiraRoutes({
      open: [
        { key: 'NQ-3', fields: { summary: `${prefix} (HDMI1, 4K120)`, status: { name: 'To Do' } } },
      ],
    });
    const result = await findRelatedContext({ sampleId: 'frl-fallback', projectKey: 'nq' }, {}, ON);

    expect(result.relatedContext).toMatchObject({
      projectKey: 'NQ',
      recommendation: { decision: 'add', duplicateKey: 'NQ-3' },
      openDuplicates: [{ key: 'NQ-3', url: 'https://x.atlassian.net/browse/NQ-3' }],
      gateUrl: 'https://x.atlassian.net/browse/NQ',
    });
    expect(result.nextRecommendedAction).toMatchObject({
      tool: ACTION_KEYS.write,
      inputs: { sampleId: 'frl-fallback', projectKey: 'NQ', targetIssueKey: 'NQ-3' },
    });
    expect(result.guardrails.verifiedEvidenceLines.length).toBeGreaterThan(0);
    expect(jiraWrites()).toEqual([]);
  });

  it('같은 단계에서 원인이 확정된 티켓이 있으면 알려진 원인으로 돌려준다', async () => {
    jiraRoutes({
      known: [
        {
          key: 'NQ-13',
          fields: { assignee: { accountId: 'ann', displayName: 'Ann' } },
          properties: {
            'hdmi-resolution': {
              version: 1,
              causeKey: 'NQ-1',
              causeTitle: 'Kite firmware 1.08',
              category: 'sink-firmware',
              countermeasure: 'Firmware 1.09',
              verified: true,
              stage: 'link',
              rules: ['R4'],
              context: { sink: 'Monitor-Kite27', sinkFw: '1.08' },
              at: '2026-12-01T00:00:00.000Z',
            },
          },
        },
      ],
    });
    const result = await findRelatedContext({ sampleId: 'frl-fallback', projectKey: 'NQ' });
    expect(result.relatedContext.knownCauses).toEqual([
      expect.objectContaining({
        causeKey: 'NQ-1',
        cause: 'Kite firmware 1.08',
        category: 'Sink firmware',
        tickets: 1,
        verifiedFixes: 1,
        fix: 'Firmware 1.09',
        sameRule: true,
        fixedBy: ['Ann'],
        ticketKeys: ['NQ-13'],
      }),
    ]);
    expect(jiraWrites()).toEqual([]);
  });

  it('채팅 쓰기가 꺼져 있으면 쓰기 도구를 권하지 않고 프로젝트 페이지를 안내한다', async () => {
    const result = await findRelatedContext({ sampleId: 'frl-fallback', projectKey: 'NQ' }, {}, {});
    expect(result.nextRecommendedAction.tool).toBeNull();
    expect(result.nextRecommendedAction.inputs).toBeUndefined();
    expect(result.nextRecommendedAction.reason).toMatch('turned off');
    expect(result.nextRecommendedAction.reason).toMatch('https://x.atlassian.net/browse/NQ');
  });

  it('중복이 없으면 새 티켓을 다음 단계로 안내한다', async () => {
    const result = await findRelatedContext({ sampleId: 'frl-fallback', projectKey: 'NQ' }, {}, ON);
    expect(result.relatedContext.recommendation.decision).toBe('new');
    expect(result.nextRecommendedAction).toMatchObject({
      tool: ACTION_KEYS.write,
      inputs: { projectKey: 'NQ' },
    });
  });

  it('두 번째 인자 context 의 cloudId 나 installContext 로도 Teamwork Graph 를 부른다', async () => {
    const spy = jest.spyOn(gateFlow, 'runGate');
    await findRelatedContext(
      { sampleId: 'frl-fallback', projectKey: 'NQ' },
      { cloudId: 'cloud-from-ctx' },
    );
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ cloudId: 'cloud-from-ctx' }));

    await findRelatedContext(
      { sampleId: 'frl-fallback', projectKey: 'NQ' },
      { installContext: 'ari:cloud:jira::12345678-aaaa-bbbb-cccc-1234567890ab' },
    );
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ cloudId: '12345678-aaaa-bbbb-cccc-1234567890ab' }),
    );
    spy.mockRestore();
  });
});

describe('create-or-add-evidence', () => {
  it.each([undefined, 'false', 'TRUE', '1'])(
    '쓰기 변수가 %s 면 아무것도 쓰지 않고 판정 게이트 링크를 준다',
    async (value) => {
      const result = await createOrAddEvidence(
        { sampleId: 'frl-fallback', projectKey: 'NQ' },
        {},
        { [WRITE_SWITCH]: value },
      );
      expect(result).toMatchObject({
        written: false,
        fallback: { gateUrl: 'https://x.atlassian.net/browse/NQ' },
      });
      expect(jiraWrites()).toEqual([]);
    },
  );

  it.each([{}, { targetIssueKey: 'NQ-3' }])('hold 면 %o 로 불러도 쓰지 않는다', async (extra) => {
    jiraRoutes({ open: [duplicate('NQ-3')] });
    const result = await createOrAddEvidence(
      { logText: holdLog, projectKey: 'NQ', ...extra },
      {},
      ON,
    );
    expect(result).toMatchObject({ written: false });
    expect(result.reason).toMatch('"hold"');
    expect(jiraWrites()).toEqual([]);
  });

  it('중복이 있는데 targetIssueKey 가 없으면 만들지 않고 다시 부를 입력을 준다', async () => {
    jiraRoutes({ open: [duplicate('NQ-3')] });
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ' },
      {},
      ON,
    );
    expect(result.written).toBe(false);
    expect(result.reason).toMatch('NQ-3');
    expect(result.nextRecommendedAction.inputs).toMatchObject({ targetIssueKey: 'NQ-3' });
    expect(jiraWrites()).toEqual([]);
  });

  it('targetIssueKey 가 중복 후보면 그 이슈에 근거 코멘트와 판정 기록을 남긴다', async () => {
    jiraRoutes({ open: [duplicate('NQ-2'), duplicate('NQ-3')] });
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ', targetIssueKey: 'nq-3' },
      { principal: { accountId: 'acc-9' } },
      ON,
    );
    expect(result).toMatchObject({
      written: true,
      action: 'evidence-added',
      issue: { key: 'NQ-3', reproCount: 2 },
    });
    const verdictPut = jiraWrites().find(([path]) => path.endsWith('/properties/hdmi-verdict'));
    expect(JSON.parse(verdictPut[1].body).records[0]).toMatchObject({
      decision: 'add',
      actor: 'acc-9',
    });
  });

  it('중복 후보가 아닌 이슈에는 근거를 달지 않고 후보를 안내한다', async () => {
    jiraRoutes({ open: [duplicate('NQ-3')] });
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ', targetIssueKey: 'NQ-9' },
      {},
      ON,
    );
    expect(result.written).toBe(false);
    expect(result.nextRecommendedAction.inputs).toMatchObject({ targetIssueKey: 'NQ-3' });
    expect(jiraWrites()).toEqual([]);
  });

  it('게이트가 new 면 targetIssueKey 를 줘도 근거를 달지 않는다', async () => {
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ', targetIssueKey: 'NQ-3' },
      {},
      ON,
    );
    expect(result).toMatchObject({ written: false });
    expect(result.reason).toMatch('No open ticket matches');
    expect(jiraWrites()).toEqual([]);
  });

  it('다른 프로젝트 이슈에는 근거를 달지 않는다', async () => {
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ', targetIssueKey: 'OTHER-1' },
      {},
      ON,
    );
    expect(result.error).toMatch('targetIssueKey must be an issue in project NQ');
    expect(jiraWrites()).toEqual([]);
  });

  it('게이트가 new 를 추천하면 새 티켓을 만들고 샘플 로그면 데모로 표시한다', async () => {
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ' },
      {},
      ON,
    );
    expect(result).toMatchObject({ written: true, action: 'created', issue: { key: 'NQ-20' } });
    const created = jiraWrites().find(([path]) => path === '/rest/api/3/issue');
    expect(JSON.parse(created[1].body).fields.labels).toContain('hdmi-demo-sample');
  });

  it('새 티켓은 판정 게이트가 추천한 담당자에게 배정한다', async () => {
    const spy = jest.spyOn(gateFlow, 'runGate').mockResolvedValueOnce({
      analysis: analyzeAndValidate(demoLog),
      gate: {
        recommendation: { decision: 'new', teamId: 't1', assignee: { accountId: 'ann' } },
        teams: [{ id: 't1', name: 'Display Team' }],
      },
    });
    const result = await createOrAddEvidence(
      { sampleId: 'frl-fallback', projectKey: 'NQ' },
      {},
      ON,
    );
    expect(result).toMatchObject({ written: true, action: 'created' });
    const created = jiraWrites().find(([path]) => path === '/rest/api/3/issue');
    expect(JSON.parse(created[1].body).fields.assignee).toEqual({ accountId: 'ann' });
    spy.mockRestore();
  });

  it('정상 로그는 쓰지 않는다', async () => {
    const result = await createOrAddEvidence({ sampleId: 'normal', projectKey: 'NQ' }, {}, ON);
    expect(result).toMatchObject({ written: false });
    expect(result.reason).toMatch('"normal"');
    expect(jiraWrites()).toEqual([]);
  });
});

describe('gateRecordOf', () => {
  it('판정 게이트 결과에서 기록할 값만 고른다', () => {
    const gate = {
      recommendation: { decision: 'new', teamId: 't1' },
      teams: [{ id: 't1', name: 'Display Link Team' }],
    };
    expect(gateRecordOf(gate)).toEqual({
      recommended: 'new',
      teamName: 'Display Link Team',
    });
    expect(gateRecordOf(undefined)).toBeUndefined();
  });
});

describe('다음 도구 입력', () => {
  it('로그 자리표시 문구가 그대로 오면 원문을 다시 달라고 한다', async () => {
    const result = await resolveLog({ logText: '<the same log text>' });
    expect(result.error).toMatch('placeholder');
    expect(result.howToFix).toBeDefined();
  });

  it('프로젝트 키가 없으면 보고 있는 이슈 키에서 얻는다', async () => {
    requestJira.mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: '7' }) });
    const result = await resolveProject({ context: { jira: { issueKey: 'NQ-3' } } });
    expect(result).toEqual({ projectKey: 'NQ', projectId: '7' });
  });

  it('PC 리포트의 verdictMeaning 은 화면 켜짐 누락을 말하지 않는다', async () => {
    const result = await analyzeHdmiLog({
      logText: '# capture=pc-windows\n09:00:00.000 SRC RESUME',
    });
    expect(result.diagnosis.verdictMeaning).toMatch('cannot show whether video came on');
  });
});
