import {
  addComment,
  createIssueRaw,
  findDoneTransition,
  findRelatesLinkType,
  getCreateMeta,
  getSiteUrl,
  issueUrl,
  linkIssues,
  searchIssuesByLabel,
  transitionIssue,
} from '../services/jira';
import { getTeamContext } from '../services/teamworkGraph';
import { planAssignees, SEED_ISSUES, SEED_LABEL } from './seed';

/** Issues created at once. Creation is split into parallel batches so it finishes within the resolver time limit. */
const CONCURRENCY = 4;

async function inBatches(items, size, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    results.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return results;
}

const shortError = (error) => (String(error).length > 160 ? `${String(error).slice(0, 159)}…` : String(error));

/**
 * Done transitions run one at a time. Concurrent transitions in the same project can make Jira return a cluster lock error
 * (seen on a real site), so a failed transition is retried once.
 * @returns {Promise<{ resolved: number, failed: string[], noTransition: boolean }>}
 */
async function resolveSequentially(issueKeys) {
  const result = { resolved: 0, failed: [], noTransition: false, error: null };
  if (!issueKeys.length) return result;
  const transitionId = await findDoneTransition(issueKeys[0]);
  if (!transitionId) return { ...result, noTransition: true };
  for (const key of issueKeys) {
    let moved = await transitionIssue(key, transitionId);
    if (moved.error) moved = await transitionIssue(key, transitionId);
    if (moved.error) {
      result.failed.push(key);
      result.error = moved.error;
    } else result.resolved += 1;
  }
  return result;
}

/** Demo history already created: seed id → issue key */
export function existingSeedKeys(items = []) {
  const keys = {};
  for (const item of items) {
    const id = item.labels.find((l) => /^seed-\d+$/.test(l));
    if (id && !keys[id]) keys[id] = item.key;
  }
  return keys;
}

/**
 * Creates the demo history (simulated past tickets) in the project. Runs only when clicked and skips items that already exist.
 * - Assignee: members of the team linked to the project (Teamwork Graph), per stage in turn. Without members, the person who clicked.
 * - Resolved items get a cause/action comment and, after everything is created, are moved to done one at a time (including ones that failed last time).
 * - Items listed in relates are linked with "Relates".
 * If it is cut off midway (e.g. by the time limit), clicking again creates only the remaining items.
 */
export async function loadDemoHistory({ projectKey, cloudId, projectId, accountId }) {
  const existing = await searchIssuesByLabel(projectKey, SEED_LABEL);
  if (existing.error) return existing;
  const keys = existingSeedKeys(existing.items);
  const doneKeys = new Set(existing.items.filter((i) => i.done).map((i) => i.key));
  const missing = SEED_ISSUES.filter((issue) => !keys[issue.id]);
  const existingCount = SEED_ISSUES.length - missing.length;
  const warnings = [];
  const warnOnce = (message) => {
    if (!warnings.includes(message)) warnings.push(message);
  };

  /** Moves history that should be resolved but is not done yet to done, one at a time (including ones that failed last time). */
  const resolvePending = async () => {
    const pending = SEED_ISSUES.filter((i) => i.resolved && keys[i.id] && !doneKeys.has(keys[i.id])).map((i) => keys[i.id]);
    const outcome = await resolveSequentially(pending);
    if (outcome.noTransition) {
      warnOnce('No transition into a done status was found, so resolved items were left open. Please move them to done by hand.');
    } else if (outcome.failed.length) {
      warnOnce(`Could not move ${outcome.failed.join(', ')} to done (${shortError(outcome.error)}). Click again to retry.`);
    }
    return outcome.resolved;
  };

  if (!missing.length) {
    const resolvedNow = await resolvePending();
    return { created: [], existing: existingCount, total: SEED_ISSUES.length, resolvedNow, assignedBy: null, warnings };
  }

  const meta = await getCreateMeta(projectKey);
  if (meta.error) return meta;
  if (!meta.support.labels) {
    return { error: 'This project does not support labels, so the demo history cannot be created (duplicates and history are found by label).' };
  }

  const twg = await getTeamContext({ cloudId, projectId, includeItems: false });
  const teams = twg.teams ?? [];
  const hasMembers = teams.some((t) => (t.members ?? []).some((m) => m.accountId));
  const assignees = planAssignees(missing, teams, accountId ?? null);

  const createOne = async (issue) => {
    const fields = {
      project: { key: projectKey },
      issuetype: { id: meta.issueType.id },
      summary: issue.summary,
      description: issue.description,
      labels: issue.labels,
    };
    if (meta.support.priorities?.includes(issue.priority)) fields.priority = { name: issue.priority };
    if (assignees[issue.id]) fields.assignee = { accountId: assignees[issue.id] };

    let created = await createIssueRaw(fields);
    if (created.error && fields.assignee) {
      delete fields.assignee;
      warnOnce('Some issues could not be assigned and were created without an assignee (check that team members can be assigned in this project).');
      created = await createIssueRaw(fields);
    }
    if (created.error) {
      warnOnce(`Some items could not be created (${shortError(created.error)}). Click again to create only the remaining items.`);
      return null;
    }

    if (issue.resolved) {
      const comment = await addComment(created.key, issue.resolutionComment);
      if (comment.error) warnOnce(`Some resolution comments could not be added (${shortError(comment.error)}).`);
    }
    keys[issue.id] = created.key;
    return { id: issue.id, key: created.key, summary: issue.summary, resolved: issue.resolved };
  };

  const created = (await inBatches(missing, CONCURRENCY, createOne)).filter(Boolean);

  const links = created.flatMap((c) => {
    const issue = missing.find((m) => m.id === c.id);
    return issue.relates.filter((id) => keys[id]).map((id) => [c.key, keys[id]]);
  });
  if (links.length) {
    const linkType = await findRelatesLinkType();
    if (!linkType) warnOnce('Could not read the issue link types, so related tickets were not linked.');
    else {
      const results = await Promise.all(links.map(([a, b]) => linkIssues(linkType.name, a, b)));
      const failed = results.find((r) => r.error);
      if (failed) warnOnce(`Some related-ticket links could not be created (${shortError(failed.error)}).`);
    }
  }

  const resolvedNow = await resolvePending();

  const siteUrl = await getSiteUrl();
  return {
    created: created.map((c) => ({ ...c, url: issueUrl(siteUrl, c.key) })),
    existing: existingCount,
    total: SEED_ISSUES.length,
    resolvedNow,
    assignedBy: hasMembers ? 'team' : accountId ? 'you' : 'none',
    teams: teams.map((t) => t.name),
    warnings,
  };
}
