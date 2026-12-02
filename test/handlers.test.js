import api from '@forge/api';
import { getIssueSummary, toSummary } from '../src/resolvers/handlers';

jest.mock('@forge/api', () => {
  const requestJira = jest.fn();
  return {
    __esModule: true,
    default: { asUser: () => ({ requestJira }) },
    route: (strings, ...values) =>
      strings.reduce((acc, s, i) => acc + s + (i < values.length ? values[i] : ''), ''),
    __requestJira: requestJira,
  };
});

const { __requestJira: requestJira } = jest.requireMock('@forge/api');

const issueContext = { context: { extension: { issue: { key: 'DEMO-1' } } } };

beforeEach(() => requestJira.mockReset());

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
    requestJira.mockResolvedValue({
      ok: true,
      json: async () => ({ fields: { summary: '테스트', status: { name: '할 일' } } }),
    });

    const result = await getIssueSummary(issueContext);

    expect(requestJira).toHaveBeenCalledWith(
      '/rest/api/3/issue/DEMO-1?fields=summary,status,assignee,comment'
    );
    expect(result).toMatchObject({ key: 'DEMO-1', summary: '테스트', status: '할 일' });
    expect(api.asUser).toBeDefined();
  });

  it('API 오류 시 상태 코드를 담아 반환한다', async () => {
    requestJira.mockResolvedValue({ ok: false, status: 403 });
    await expect(getIssueSummary(issueContext)).resolves.toEqual({
      error: 'Jira API 오류 (403)',
    });
  });
});
