// @forge/api 공용 목. 테스트 파일에서 jest.mock('@forge/api', () => require('./forgeApiMock')) 로 사용합니다.
const requestJira = jest.fn();

module.exports = {
  __esModule: true,
  default: { asUser: () => ({ requestJira }) },
  route: (strings, ...values) =>
    strings.reduce(
      (acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''),
      ''
    ),
  mocks: { requestJira },
};
