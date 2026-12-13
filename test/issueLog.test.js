import { adfToText, codeBlock, doc, paragraph, text } from '../src/core/analysis/adf';
import { findEdidHexBlock, synthesizeEdidHex } from '../src/core/analysis/edid';
import { findLogInText, pickIssueLog } from '../src/core/analysis/issueLog';
import { logLinesOf } from '../src/core/analysis/parser';
import { ISSUE_TEXT } from '../src/core/constant/jira';
import { findIssueLog } from '../src/flows/issueLog';
import { getIssueTexts } from '../src/services/jira';
import { sampleById } from '../src/data/samples';
import { pcReport } from './fixtures/pcReport';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

const demoLog = sampleById('frl-fallback').text;
const edidHex = synthesizeEdidHex();
/** 16바이트씩 줄을 나눈 EDID 덤프 */
const edidDump = edidHex.match(/.{1,32}/g).join('\n');
const prose = (body) => `The monitor goes black after sleep.\n\n${body}\n\nTried two cables.`;

beforeEach(() => jest.resetAllMocks());

describe('adfToText', () => {
  it('단락 안 줄바꿈(hardBreak)과 코드 블록을 줄바꿈으로 둔다', () => {
    const body = doc([
      paragraph(text('first'), { type: 'hardBreak' }, text('second')),
      codeBlock('a\nb'),
    ]);
    expect(adfToText(body)).toBe('first\nsecond\na\nb\n');
  });
});

describe('Jira 에 그냥 붙여 넣은 로그 (머리줄이 제목으로 바뀜)', () => {
  it('제목이 된 "# key=value" 줄을 머리줄로 되살린다', () => {
    const body = doc([
      paragraph(text('Black screen after sleep')),
      { type: 'heading', attrs: { level: 1 }, content: [text('capture=pc-windows port=HDMI1')] },
      paragraph(
        text('09:14:01.800 SRC RESUME'),
        { type: 'hardBreak' },
        text('09:14:03.000 SRC ERROR code=DISPLAY_DRIVER_RESET'),
      ),
    ]);
    const found = findLogInText(adfToText(body));
    expect(found.text.split('\n')[0]).toBe('# capture=pc-windows port=HDMI1');
    expect(found.events).toBe(2);
  });
});

describe('로그 머리줄이 아닌 제목', () => {
  it('"# " 를 붙이지 않는다', () => {
    const body = doc([{ type: 'heading', attrs: { level: 3 }, content: [text('Analysis')] }]);
    expect(adfToText(body)).toBe('Analysis\n');
  });
});

describe('logLinesOf', () => {
  it('설명 문장은 버리고 머리줄과 알려진 이벤트 줄만 남긴다', () => {
    const lines = logLinesOf(
      prose('# sink=Mon\n  09:00:00.000 SNK HPD state=HIGH\n09:00:01 SNK FOO x=1'),
    );
    expect(lines).toEqual(['# sink=Mon', '09:00:00.000 SNK HPD state=HIGH']);
  });
});

describe('findEdidHexBlock', () => {
  it('설명 사이에 있는 hex 덤프를 찾는다', () => {
    expect(findEdidHexBlock(prose(edidDump))).toBe(edidDump.split('\n').join(' '));
  });

  it('한 블록보다 짧은 hex 는 EDID 로 보지 않는다', () => {
    expect(findEdidHexBlock(prose('00 ff ff ff\nab cd'))).toBeNull();
  });
});

describe('findLogInText', () => {
  it('설명과 섞인 로그에서 로그 줄만 꺼낸다', () => {
    const found = findLogInText(prose(demoLog));
    expect(found.text).toBe(logLinesOf(demoLog).join('\n'));
    expect(found.events).toBeGreaterThanOrEqual(2);
  });

  it('이벤트 한 줄 인용은 로그로 보지 않는다', () => {
    expect(findLogInText(prose('09:00:00.000 SNK HPD state=HIGH'))).toBeNull();
  });

  it('로그가 없으면 EDID 덤프나 "# edid=" 머리줄을 찾는다', () => {
    expect(findLogInText(prose(edidDump))).toEqual({ edidHex: expect.any(String) });
    expect(findLogInText(prose(`# edid=${edidHex}`))).toEqual({ edidHex });
  });

  it('EDID 머리가 아닌 hex 는 버린다', () => {
    expect(findLogInText('ab'.repeat(128))).toBeNull();
  });
});

describe('수집 프로그램이 만든 PC 리포트', () => {
  it('이벤트가 한 줄이어도 로그로 읽는다 (일반 로그는 두 줄부터)', () => {
    const one = pcReport('21:25:00.000 SRC RESUME');
    expect(findLogInText(prose(one))).toMatchObject({ events: 1 });
    expect(findLogInText(prose('21:25:00.000 SRC RESUME'))).toBeNull();
  });

  it('이벤트가 없으면 EDID 와 기기 정보를 돌려준다', () => {
    const found = findLogInText(prose(pcReport()));
    expect(found.edidHex).toEqual(expect.any(String));
    expect(found.specs).toMatchObject({ capture: 'pc-windows', sink: 'LG HDR 4K' });
  });
});

describe('pickIssueLog', () => {
  it('로그가 EDID 보다 먼저이고, 같은 종류면 앞에 온 글이 먼저다', () => {
    const picked = pickIssueLog([
      { text: edidDump, where: ISSUE_TEXT.COMMENT },
      { text: demoLog, where: ISSUE_TEXT.DESCRIPTION },
    ]);
    expect(picked).toMatchObject({ where: ISSUE_TEXT.DESCRIPTION, text: expect.any(String) });
    expect(pickIssueLog([{ text: edidDump, where: ISSUE_TEXT.COMMENT }])).toMatchObject({
      where: ISSUE_TEXT.COMMENT,
      edidHex: expect.any(String),
    });
    expect(pickIssueLog([{ text: 'nothing here', where: ISSUE_TEXT.COMMENT }])).toBeNull();
  });
});

describe('getIssueTexts and findIssueLog', () => {
  const adfOf = (value) => doc(value.split('\n').map((line) => paragraph(text(line || ' '))));
  const routes = ({ description, comments = [], issueOk = true }) =>
    requestJira.mockImplementation(async (path) => {
      if (path.includes('/comment?'))
        return ok({ comments: comments.map((c) => ({ body: adfOf(c) })) });
      if (!issueOk) return { ok: false, status: 404, json: async () => ({ errorMessages: ['x'] }) };
      return ok({ fields: { description: description ? adfOf(description) : null } });
    });

  it('설명과 최근 코멘트를 평문으로 읽는다', async () => {
    routes({ description: 'hello', comments: ['newest', 'older'] });
    await expect(getIssueTexts('NQ-1')).resolves.toEqual({
      description: 'hello',
      comments: ['newest', 'older'],
    });
    expect(requestJira.mock.calls.map(([path]) => path)).toEqual([
      '/rest/api/3/issue/NQ-1?fields=description',
      '/rest/api/3/issue/NQ-1/comment?orderBy=-created&maxResults=20',
    ]);
  });

  it('이슈를 못 읽으면 오류를 돌려준다', async () => {
    routes({ issueOk: false });
    expect((await findIssueLog('NQ-1')).error).toMatch('Could not read the issue');
  });

  it('코멘트에 붙인 로그를 찾는다', async () => {
    routes({ description: 'see comment', comments: [prose(demoLog)] });
    const { found } = await findIssueLog('NQ-1');
    expect(found).toMatchObject({ where: ISSUE_TEXT.COMMENT });
    expect(found.text).toContain('FRL_TRAIN');
  });
});
