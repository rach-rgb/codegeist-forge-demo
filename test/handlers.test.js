import {
  getIssueSummary,
  getMyGraphWork,
  getRelatedPages,
  toSummary,
} from '../src/resolvers/handlers';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestConfluence, requestTeamworkGraph } =
  jest.requireMock('@forge/api').mocks;

const issueContext = { context: { extension: { issue: { key: 'DEMO-1' } } } };
const ok = (body) => ({ ok: true, json: async () => body });

beforeEach(() => jest.clearAllMocks());

describe('toSummary', () => {
  it('Jira 필드를 요약 형태로 변환한다', () => {
    expect(
      toSummary('DEMO-1', {
        summary: '로그인 버그',
        status: { name: '진행 중' },
        assignee: { displayName: '홍길동' },
        comment: { total: 3 },
      })
    ).toEqual({
      key: 'DEMO-1',
      summary: '로그인 버그',
      status: '진행 중',
      assignee: '홍길동',
      commentCount: 3,
    });
  });

  it('빠진 필드는 기본값으로 채운다', () => {
    expect(toSummary('DEMO-2')).toEqual({
      key: 'DEMO-2',
      summary: '',
      status: '알 수 없음',
      assignee: '미지정',
      commentCount: 0,
    });
  });
});

describe('getIssueSummary', () => {
  it('이슈 컨텍스트가 없으면 오류를 반환한다', async () => {
    await expect(getIssueSummary({ context: {} })).resolves.toEqual({
      error: '이슈 컨텍스트를 찾을 수 없습니다.',
    });
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('Jira API 를 호출하고 결과를 요약한다', async () => {
    requestJira.mockResolvedValue(ok({ fields: { summary: '테스트', status: { name: '할 일' } } }));

    const result = await getIssueSummary(issueContext);

    expect(requestJira).toHaveBeenCalledWith(
      '/rest/api/3/issue/DEMO-1?fields=summary,status,assignee,comment'
    );
    expect(result).toMatchObject({ key: 'DEMO-1', summary: '테스트', status: '할 일' });
  });

  it('API 오류 시 상태 코드를 담아 반환한다', async () => {
    requestJira.mockResolvedValue({ ok: false, status: 403 });
    await expect(getIssueSummary(issueContext)).resolves.toEqual({
      error: 'Jira API 오류 (403)',
    });
  });
});

describe('getRelatedPages', () => {
  it('이슈 요약으로 Confluence 를 검색한다', async () => {
    requestJira.mockResolvedValue(ok({ fields: { summary: '계약서 검토' } }));
    requestConfluence.mockResolvedValue(
      ok({ _links: { base: 'https://x.atlassian.net/wiki' }, results: [{ content: { id: '1', title: 'A' }, url: '/p/1' }] })
    );

    const result = await getRelatedPages(issueContext);

    expect(decodeURIComponent(requestConfluence.mock.calls[0][0])).toContain(
      'text ~ "계약서 검토"'
    );
    expect(result.pages[0]).toMatchObject({ id: '1', title: 'A', url: 'https://x.atlassian.net/wiki/p/1' });
  });

  it('Jira 오류는 그대로 전달하고 Confluence 는 호출하지 않는다', async () => {
    requestJira.mockResolvedValue({ ok: false, status: 404 });
    await expect(getRelatedPages(issueContext)).resolves.toEqual({ error: 'Jira API 오류 (404)' });
    expect(requestConfluence).not.toHaveBeenCalled();
  });
});

describe('getMyGraphWork', () => {
  it('현재 사용자 ARI 로 Teamwork Graph 를 조회한다', async () => {
    requestTeamworkGraph.mockResolvedValue(ok({ data: { atlassianUserAssignedJiraWorkItems: { edges: [] } } }));

    await expect(getMyGraphWork({ context: { accountId: 'abc' } })).resolves.toEqual({ items: [] });
    expect(requestTeamworkGraph.mock.calls[0][1]).toEqual({
      userId: 'ari:cloud:identity::user/abc',
    });
  });
});
