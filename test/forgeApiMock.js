// Shared @forge/api mock. Use it in test files with jest.mock('@forge/api', () => require('./forgeApiMock')).
const requestJira = jest.fn();
const requestTeamworkGraph = jest.fn();
const fetch = jest.fn();

module.exports = {
  __esModule: true,
  default: { asUser: () => ({ requestJira, requestTeamworkGraph }) },
  fetch,
  route: (strings, ...values) =>
    strings.reduce(
      (acc, s, i) => acc + s + (i < values.length ? encodeURIComponent(values[i]) : ''),
      ''
    ),
  mocks: { requestJira, requestTeamworkGraph, fetch },
};
