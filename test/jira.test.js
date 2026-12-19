import {
  createIssue,
  getIssueProperty,
  issueUrl,
  pickIssueType,
  readFieldSupport,
  setIssueProperty,
} from '../src/services/jira';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira } = jest.requireMock('@forge/api').mocks;
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const bad = (status, body = {}) => ({ ok: false, status, json: async () => body });

beforeEach(() => jest.clearAllMocks());

describe('pickIssueType', () => {
  it('Bug 를 먼저, 없으면 Task, 그다음 첫 유형 (하위 작업 제외)', () => {
    expect(pickIssueType([{ name: 'Task' }, { name: 'Bug' }]).name).toBe('Bug');
    expect(pickIssueType([{ name: 'Story' }, { name: 'Task' }]).name).toBe('Task');
    expect(pickIssueType([{ name: 'Sub-task', subtask: true }, { name: 'Story' }]).name).toBe(
      'Story',
    );
    expect(pickIssueType([])).toBeNull();
  });
});

describe('readFieldSupport', () => {
  it('labels·priority 지원 여부를 읽는다', () => {
    expect(
      readFieldSupport([
        { fieldId: 'labels' },
        { fieldId: 'priority', allowedValues: [{ name: 'High' }, { name: 'Medium' }] },
      ]),
    ).toEqual({ labels: true, priorities: ['High', 'Medium'] });
    expect(readFieldSupport([])).toEqual({ labels: false, priorities: null });
  });
});

describe('issueUrl', () => {
  it('사이트 주소로 browse 링크를 만든다', () => {
    expect(issueUrl('https://x.atlassian.net', 'NQ-1')).toBe('https://x.atlassian.net/browse/NQ-1');
    expect(issueUrl(undefined, 'NQ-1')).toBe('/browse/NQ-1');
  });
});

describe('createIssue', () => {
  const input = {
    projectKey: 'NQ',
    summary: 's',
    description: { type: 'doc', version: 1, content: [] },
    priority: 'High',
    labels: ['hdmi'],
  };

  const mockMeta = (fields) => {
    requestJira
      .mockResolvedValueOnce(ok({ issueTypes: [{ id: '1', name: 'Bug' }] }))
      .mockResolvedValueOnce(ok({ fields }));
  };

  it('지원하는 필드를 모두 넣어 이슈를 만든다', async () => {
    mockMeta([{ fieldId: 'labels' }, { fieldId: 'priority', allowedValues: [{ name: 'High' }] }]);
    requestJira
      .mockResolvedValueOnce(
        ok({ key: 'NQ-7', self: 'https://api.atlassian.com/ex/jira/c/rest/api/3/issue/7' }, 201),
      )
      .mockResolvedValueOnce(ok({ baseUrl: 'https://x.atlassian.net' }));

    const result = await createIssue(input);

    expect(requestJira.mock.calls[0][0]).toBe('/rest/api/3/issue/createmeta/NQ/issuetypes');
    expect(requestJira.mock.calls[1][0]).toBe('/rest/api/3/issue/createmeta/NQ/issuetypes/1');
    const [path, options] = requestJira.mock.calls[2];
    expect(path).toBe('/rest/api/3/issue');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body).fields).toEqual({
      project: { key: 'NQ' },
      issuetype: { id: '1' },
      summary: 's',
      description: input.description,
      labels: ['hdmi'],
      priority: { name: 'High' },
    });
    expect(requestJira.mock.calls[3][0]).toBe('/rest/api/3/serverInfo');
    expect(result).toEqual({
      key: 'NQ-7',
      url: 'https://x.atlassian.net/browse/NQ-7',
      issueType: 'Bug',
      warnings: [],
    });
  });

  it('priority·labels 가 없는 프로젝트면 빼고 경고한다', async () => {
    mockMeta([]);
    requestJira
      .mockResolvedValueOnce(ok({ key: 'NQ-8', self: '' }, 201))
      .mockResolvedValueOnce(bad(500));

    const result = await createIssue(input);

    expect(result.url).toBe('/browse/NQ-8');
    const fields = JSON.parse(requestJira.mock.calls[2][1].body).fields;
    expect(fields.labels).toBeUndefined();
    expect(fields.priority).toBeUndefined();
    expect(result.warnings).toHaveLength(2);
  });

  it('이슈 유형을 못 읽으면 오류를 돌려준다', async () => {
    requestJira.mockResolvedValueOnce(bad(403, { errorMessages: ['Forbidden'] }));
    await expect(createIssue(input)).resolves.toEqual({
      error: 'Could not read issue types (Forbidden)',
    });
  });

  it('생성 실패 메시지를 전달한다', async () => {
    mockMeta([]);
    requestJira.mockResolvedValueOnce(bad(400, { errors: { summary: 'Too long' } }));
    await expect(createIssue(input)).resolves.toEqual({
      error: 'Could not create the issue (Too long)',
    });
  });
});

describe('issue property', () => {
  it('PUT 으로 저장한다', async () => {
    requestJira.mockResolvedValueOnce(ok({}, 200));
    await expect(setIssueProperty('NQ-1', { a: 1 })).resolves.toEqual({ ok: true });
    const [path, options] = requestJira.mock.calls[0];
    expect(path).toBe('/rest/api/3/issue/NQ-1/properties/hdmi-analysis');
    expect(options).toMatchObject({ method: 'PUT', body: '{"a":1}' });
  });

  it('없으면 value null', async () => {
    requestJira.mockResolvedValueOnce(bad(404));
    await expect(getIssueProperty('NQ-1')).resolves.toEqual({ value: null });
  });

  it('있으면 value 를 돌려준다', async () => {
    requestJira.mockResolvedValueOnce(ok({ key: 'hdmi-analysis', value: { verdict: 'issue' } }));
    await expect(getIssueProperty('NQ-1')).resolves.toEqual({ value: { verdict: 'issue' } });
  });
});

describe('네트워크 오류', () => {
  it('요청이 예외로 실패해도 throw 하지 않고 { error } 로 돌려준다', async () => {
    requestJira.mockRejectedValueOnce(new Error('socket hang up'));
    const result = await setIssueProperty('NQ-1', { a: 1 });
    expect(result.error).toMatch('Could not save the data');
    expect(result.error).toMatch('socket hang up');
  });
});
