import { buildCql, toPages, searchPages } from '../src/services/confluence';
import { getAssignedWorkItems, toWorkItems } from '../src/services/teamworkGraph';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const { requestConfluence, requestTeamworkGraph } = jest.requireMock('@forge/api').mocks;

beforeEach(() => jest.clearAllMocks());

describe('buildCql', () => {
  it('예약 문자를 지우고 text 검색 CQL 을 만든다', () => {
    expect(buildCql('Fix "login" (SSO) bug?')).toBe(
      'type = page AND text ~ "Fix login SSO bug" ORDER BY lastmodified DESC'
    );
  });

  it('빈 입력이면 null', () => {
    expect(buildCql('  ')).toBeNull();
    expect(buildCql(undefined)).toBeNull();
  });

  it('단어는 최대 8개까지만 쓴다', () => {
    expect(buildCql('a b c d e f g h i j')).toContain('"a b c d e f g h"');
  });
});

describe('toPages', () => {
  it('하이라이트 표시를 지우고 절대 URL 을 만든다', () => {
    expect(
      toPages({
        _links: { base: 'https://x/wiki' },
        results: [
          {
            content: { id: '9', title: '계약 가이드' },
            resultGlobalContainer: { title: '법무팀' },
            excerpt: '@@@hl@@@계약@@@endhl@@@ 검토\n절차',
            url: '/spaces/L/pages/9',
            lastModified: '2026-11-30',
          },
        ],
      })
    ).toEqual([
      {
        id: '9',
        title: '계약 가이드',
        space: '법무팀',
        excerpt: '계약 검토 절차',
        url: 'https://x/wiki/spaces/L/pages/9',
        lastModified: '2026-11-30',
      },
    ]);
  });
});

describe('searchPages', () => {
  it('빈 검색어면 API 를 부르지 않는다', async () => {
    await expect(searchPages('')).resolves.toEqual({ pages: [] });
    expect(requestConfluence).not.toHaveBeenCalled();
  });

  it('API 오류를 알려준다', async () => {
    requestConfluence.mockResolvedValue({ ok: false, status: 401 });
    await expect(searchPages('x')).resolves.toEqual({
      error: 'Confluence API 오류 (401)',
      pages: [],
    });
  });
});

describe('Teamwork Graph', () => {
  it('JiraWorkItem 노드만 목록으로 바꾼다', () => {
    expect(
      toWorkItems({
        data: {
          atlassianUserAssignedJiraWorkItems: {
            edges: [
              { node: { __typename: 'JiraWorkItem', id: 'ari:1', title: 'T', status: { name: 'Done' } } },
              { node: { __typename: 'Other', id: 'x' } },
              null,
            ],
          },
        },
      })
    ).toEqual([{ id: 'ari:1', title: 'T', status: 'Done' }]);
  });

  it('accountId 가 없으면 호출하지 않는다', async () => {
    await expect(getAssignedWorkItems(undefined)).resolves.toMatchObject({ items: [] });
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });

  it('GraphQL errors 를 메시지로 전달한다', async () => {
    requestTeamworkGraph.mockResolvedValue({
      ok: true,
      json: async () => ({ data: null, errors: [{ message: 'not permitted' }] }),
    });
    await expect(getAssignedWorkItems('u1')).resolves.toEqual({ error: 'not permitted', items: [] });
  });
});
