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
import { planAssignees, seedIssues, SEED_LABEL } from './seed';

/** 한 번에 만드는 이슈 수. 리졸버 시간 제한 안에 끝나도록 나눠서 병렬로 만듭니다. */
const CONCURRENCY = 4;

async function inBatches(items, size, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    results.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return results;
}

const shortError = (error) =>
  String(error).length > 160 ? `${String(error).slice(0, 159)}…` : String(error);

/**
 * 완료 전환은 한 건씩 차례로 합니다. 같은 프로젝트에서 동시에 전환하면 Jira 가 클러스터 잠금 오류를 낼 수 있어
 * (실제 사이트에서 확인) 실패하면 한 번 더 시도합니다.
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

/** 이미 만든 데모 이력: seed id → 이슈 키 */
export function existingSeedKeys(items = []) {
  const keys = {};
  for (const item of items) {
    const id = item.labels.find((l) => /^seed-\d+$/.test(l));
    if (id && !keys[id]) keys[id] = item.key;
  }
  return keys;
}

/**
 * 데모 이력(가상 과거 티켓)을 프로젝트에 만듭니다. 누를 때만 실행하고, 이미 있는 항목은 건너뜁니다.
 * - 담당자: 프로젝트에 연결된 팀(Teamwork Graph)의 팀원을 단계별로 돌아가며. 팀원이 없으면 누른 사람.
 * - 해결된 항목: 원인·조치 코멘트를 달고, 다 만든 뒤 한 건씩 완료 상태로 전환합니다 (지난번에 못 바꾼 것도 다시 시도).
 * - relates 항목끼리 "Relates" 링크를 겁니다.
 * 중간에 시간 제한 등으로 끊겨도 다시 누르면 남은 항목만 만듭니다.
 */
export async function loadDemoHistory({ projectKey, cloudId, projectId, accountId }) {
  const existing = await searchIssuesByLabel(projectKey, SEED_LABEL);
  if (existing.error) return existing;
  const SEED_ISSUES = seedIssues();
  const keys = existingSeedKeys(existing.items);
  const doneKeys = new Set(existing.items.filter((i) => i.done).map((i) => i.key));
  const missing = SEED_ISSUES.filter((issue) => !keys[issue.id]);
  const existingCount = SEED_ISSUES.length - missing.length;
  const warnings = [];
  const warnOnce = (message) => {
    if (!warnings.includes(message)) warnings.push(message);
  };

  /** 해결돼야 하는데 아직 완료가 아닌 이력을 차례로 완료 처리합니다 (지난번에 실패한 것도 다시). */
  const resolvePending = async () => {
    const pending = SEED_ISSUES.filter(
      (i) => i.resolved && keys[i.id] && !doneKeys.has(keys[i.id]),
    ).map((i) => keys[i.id]);
    const outcome = await resolveSequentially(pending);
    if (outcome.noTransition) {
      warnOnce(
        'No transition into a done status was found, so resolved items were left open. Please move them to done by hand.',
      );
    } else if (outcome.failed.length) {
      warnOnce(
        `Could not move ${outcome.failed.join(', ')} to done (${shortError(outcome.error)}). Click again to retry.`,
      );
    }
    return outcome.resolved;
  };

  if (!missing.length) {
    const resolvedNow = await resolvePending();
    return {
      created: [],
      existing: existingCount,
      total: SEED_ISSUES.length,
      resolvedNow,
      assignedBy: null,
      warnings,
    };
  }

  const meta = await getCreateMeta(projectKey);
  if (meta.error) return meta;
  if (!meta.support.labels) {
    return {
      error:
        'This project does not support labels, so the demo history cannot be created (duplicates and history are found by label).',
    };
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
    if (meta.support.priorities?.includes(issue.priority))
      fields.priority = { name: issue.priority };
    if (assignees[issue.id]) fields.assignee = { accountId: assignees[issue.id] };

    let created = await createIssueRaw(fields);
    if (created.error && fields.assignee) {
      delete fields.assignee;
      warnOnce(
        'Some issues could not be assigned and were created without an assignee (check that team members can be assigned in this project).',
      );
      created = await createIssueRaw(fields);
    }
    if (created.error) {
      warnOnce(
        `Some items could not be created (${shortError(created.error)}). Click again to create only the remaining items.`,
      );
      return null;
    }

    if (issue.resolved) {
      const comment = await addComment(created.key, issue.resolutionComment);
      if (comment.error)
        warnOnce(`Some resolution comments could not be added (${shortError(comment.error)}).`);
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
    if (!linkType)
      warnOnce('Could not read the issue link types, so related tickets were not linked.');
    else {
      const results = await Promise.all(links.map(([a, b]) => linkIssues(linkType.name, a, b)));
      const failed = results.find((r) => r.error);
      if (failed)
        warnOnce(`Some related-ticket links could not be created (${shortError(failed.error)}).`);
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
