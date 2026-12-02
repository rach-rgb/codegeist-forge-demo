import { getIssueContext, resolveIssueKey, searchConfluence } from '../src/rovo/actions';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestJira, requestConfluence } = jest.requireMock('@forge/api').mocks;
const ok = (body) => ({ ok: true, json: async () => body });

beforeEach(() => jest.clearAllMocks());

describe('resolveIssueKey', () => {
  it('입력값의 이슈 키를 우선한다', () => {
    expect(resolveIssueKey({ issueKey: ' nq2026-7 ', context: { jira: { issueKey: 'A-1' } } })).toBe(
      'NQ2026-7'
    );
  });

  it('입력이 이상하면 화면 컨텍스트를 쓴다', () => {
    expect(resolveIssueKey({ issueKey: 'the current one', context: { jira: { issueKey: 'A-1' } } })).toBe(
      'A-1'
    );
  });

  it('둘 다 없으면 null', () => {
    expect(resolveIssueKey({})).toBeNull();
  });
});

describe('getIssueContext', () => {
  it('이슈 정보와 관련 페이지를 함께 반환한다', async () => {
    requestJira.mockResolvedValue(ok({ fields: { summary: '계약 갱신' } }));
    requestConfluence.mockResolvedValue(ok({ results: [{ content: { id: '3', title: 'P' } }] }));

    const result = await getIssueContext({ context: { jira: { issueKey: 'A-1' } } });

    expect(result.issue).toMatchObject({ key: 'A-1', summary: '계약 갱신' });
    expect(result.relatedPages).toHaveLength(1);
  });

  it('이슈 키가 없으면 안내 오류를 반환한다', async () => {
    await expect(getIssueContext({})).resolves.toHaveProperty('error');
    expect(requestJira).not.toHaveBeenCalled();
  });
});

describe('searchConfluence', () => {
  it('빈 검색어는 거절한다', async () => {
    await expect(searchConfluence({ query: ' ' })).resolves.toEqual({ error: 'Search query is empty.' });
  });

  it('검색어로 최대 8개를 찾는다', async () => {
    requestConfluence.mockResolvedValue(ok({ results: [] }));
    await expect(searchConfluence({ query: 'NDA' })).resolves.toEqual({ pages: [] });
    expect(requestConfluence.mock.calls[0][0]).toContain('limit=8');
  });
});
