jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asUser: () => ({ requestJira: jest.fn() }) },
  route: (strings, ...values) => strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), ''),
}));

jest.mock('../src/services/jira', () => ({
  setIssueProperty: jest.fn(),
  deleteIssue: jest.fn(),
}));

import {
  DEMO_ISSUE_LABEL,
  DEMO_OWNER_APP,
  DEMO_OWNER_PROPERTY,
  DEMO_OWNER_VERSION,
  SEED_LABEL,
} from '../src/core/constant/demo';
import {
  buildDemoOwner,
  isDeletableDemoIssue,
  isOwnedDemoProperty,
  markDemoIssueOwnerOrRollback,
} from '../src/demo/ownership';
import { deleteIssue, setIssueProperty } from '../src/services/jira';

describe('demo ownership verification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('builds a normalized ownership payload for valid kinds', () => {
    expect(buildDemoOwner(' dp ', 'seed')).toEqual({
      owner: DEMO_OWNER_APP,
      version: DEMO_OWNER_VERSION,
      projectKey: 'DP',
      managed: true,
      kind: 'seed',
    });
    expect(buildDemoOwner('DP', 'cause').kind).toBe('cause');
    expect(buildDemoOwner('DP', 'sample').kind).toBe('sample');
    expect(() => buildDemoOwner('DP', 'unknown')).toThrow('Invalid demo owner kind');
  });

  it('validates owner, version, projectKey, and managed flag strictly', () => {
    const valid = buildDemoOwner('DP', 'seed');
    expect(isOwnedDemoProperty(valid, 'DP')).toBe(true);
    expect(isOwnedDemoProperty(valid, 'dp')).toBe(true);
    expect(isOwnedDemoProperty({ ...valid, owner: 'other' }, 'DP')).toBe(false);
    expect(isOwnedDemoProperty({ ...valid, version: 2 }, 'DP')).toBe(false);
    expect(isOwnedDemoProperty({ ...valid, projectKey: 'OTHER' }, 'DP')).toBe(false);
    expect(isOwnedDemoProperty({ ...valid, managed: false }, 'DP')).toBe(false);
    expect(isOwnedDemoProperty(null, 'DP')).toBe(false);
  });

  it('checks project, demo label, and ownership together for deletion eligibility', () => {
    const prop = buildDemoOwner('DP', 'sample');
    const item = { key: 'DP-10', projectKey: 'DP', labels: [DEMO_ISSUE_LABEL] };
    expect(isDeletableDemoIssue(item, 'DP', prop)).toBe(true);
    expect(isDeletableDemoIssue({ ...item, labels: [SEED_LABEL] }, 'DP', prop)).toBe(true);
    expect(isDeletableDemoIssue({ ...item, labels: ['unrelated'] }, 'DP', prop)).toBe(false);
    expect(isDeletableDemoIssue({ ...item, key: 'OT-10' }, 'DP', prop)).toBe(false);
    expect(isDeletableDemoIssue({ ...item, projectKey: 'OT' }, 'DP', prop)).toBe(false);
    expect(isDeletableDemoIssue(item, 'DP', null)).toBe(false);
  });

  it('rolls back newly created demo issue when recording ownership fails', async () => {
    setIssueProperty.mockResolvedValueOnce({ ok: true });
    expect(await markDemoIssueOwnerOrRollback('DP-1', 'DP', 'seed')).toEqual({ ok: true });
    expect(setIssueProperty).toHaveBeenCalledWith(
      'DP-1',
      buildDemoOwner('DP', 'seed'),
      DEMO_OWNER_PROPERTY,
    );
    expect(deleteIssue).not.toHaveBeenCalled();

    setIssueProperty.mockResolvedValueOnce({ error: 'HTTP 500' });
    deleteIssue.mockResolvedValueOnce({ ok: true });
    const rolledBack = await markDemoIssueOwnerOrRollback('DP-2', 'DP', 'cause');
    expect(rolledBack.rolledBack).toBe(true);
    expect(rolledBack.warning).toMatch('automatically deleted');

    setIssueProperty.mockResolvedValueOnce({ error: 'HTTP 500' });
    deleteIssue.mockResolvedValueOnce({ error: 'HTTP 403', status: 403 });
    const failedRollback = await markDemoIssueOwnerOrRollback('DP-3', 'DP', 'sample');
    expect(failedRollback.rolledBack).toBe(false);
    expect(failedRollback.warning).toMatch('delete DP-3 manually');
  });
});
