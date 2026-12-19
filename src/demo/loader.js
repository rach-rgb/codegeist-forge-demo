import { CAUSE_PROPERTY, RESOLUTION_PROPERTY } from '../core/constant/storage';
import {
  addComment,
  createIssueRaw,
  findDoneTransition,
  findRelatesLinkType,
  getCreateMeta,
  getSiteUrl,
  issueUrl,
  linkIssues,
  setIssueProperty,
  transitionIssue,
} from '../services/jira';
import { getTeamContext } from '../services/teamworkGraph';
import { markDemoIssueOwnerOrRollback } from './ownership';
import { planAssignees, seedCauses, seedIssues, seedResolution } from './seed';

/** 한 번에 만드는 이슈 수. 리졸버 시간 제한 안에 끝나도록 나눠서 병렬로 만듭니다. */
const CONCURRENCY = 4;
/** 원인 확정 시각을 항목마다 하루씩 앞당겨, 최근 순 정렬이 history.json 순서를 따르게 합니다. */
const DAY_MS = 24 * 60 * 60 * 1000;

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

/**
 * 데모 이력(가상 과거 티켓)을 프로젝트에 만듭니다. 호출 전에 이전 데모 티켓을 지우므로 항상 새로 만듭니다.
 * - 담당자: 프로젝트에 연결된 팀(Teamwork Graph)의 팀원을 단계별로 돌아가며. 팀원이 없으면 누른 사람.
 * - 해결된 항목: 원인·조치 코멘트를 달고, 다 만든 뒤 한 건씩 완료 상태로 전환합니다.
 * - relates 항목끼리 "Relates" 링크를 겁니다.
 * - 원인 노드(알려진 원인)를 먼저 만들고, 해결된 항목에 원인 확정 기록을 저장해 원인 노드와 링크합니다.
 */
export async function loadDemoHistory({ projectKey, cloudId, projectId, accountId }) {
  const SEED_ISSUES = seedIssues();
  const keys = {};
  const warnings = [];
  const warnOnce = (message) => {
    if (!warnings.includes(message)) warnings.push(message);
  };

  /** 해결돼야 하는 이력을 차례로 완료 처리합니다. */
  const resolvePending = async () => {
    const pending = SEED_ISSUES.filter((i) => i.resolved && keys[i.id]).map((i) => keys[i.id]);
    const outcome = await resolveSequentially(pending);
    if (outcome.noTransition) {
      warnOnce(
        'No transition into a done status was found, so resolved items were left open. Please move them to done by hand.',
      );
    } else if (outcome.failed.length) {
      warnOnce(
        `Could not move ${outcome.failed.join(', ')} to done (${shortError(outcome.error)}).`,
      );
    }
    return outcome.resolved;
  };

  // 서로 독립인 조회는 함께 보내 리졸버 시간 제한 안의 순차 왕복을 줄입니다. 담당 수는 배정에 쓰지 않습니다.
  const [meta, twg, linkType, siteUrl] = await Promise.all([
    getCreateMeta(projectKey),
    getTeamContext({ cloudId, projectId, includeItems: false }),
    findRelatesLinkType(),
    getSiteUrl(),
  ]);
  if (meta.error) return meta;
  if (!meta.support.labels) {
    return {
      error: 'This project does not support labels, so the demo history cannot be created.',
    };
  }

  const teams = twg.teams ?? [];
  const hasMembers = teams.some((t) => (t.members ?? []).some((m) => m.accountId));
  const assignees = planAssignees(SEED_ISSUES, teams, accountId ?? null);
  if (!linkType)
    warnOnce('Could not read the issue link types, so related tickets and causes were not linked.');

  /** 원인 노드 하나: 이슈를 만들고 원인 속성을 붙입니다. 실패하면 그 원인을 가리키는 항목은 원인 확정 없이 만듭니다. */
  const causes = {};
  const createCause = async (cause) => {
    const made = await createIssueRaw({
      project: { key: projectKey },
      issuetype: { id: meta.issueType.id },
      summary: cause.summary,
      description: cause.description,
      labels: cause.labels,
    });
    if (made.error) {
      warnOnce(`Some known causes could not be created (${shortError(made.error)}).`);
      return;
    }
    const owned = await markDemoIssueOwnerOrRollback(made.key, projectKey, 'cause');
    if (owned.error) {
      warnOnce(owned.warning);
      return;
    }
    const saved = await setIssueProperty(made.key, cause.property, CAUSE_PROPERTY);
    if (saved.error) {
      warnOnce(`Some known causes could not be created (${shortError(saved.error)}).`);
      return;
    }
    causes[cause.id] = { key: made.key, title: cause.title, category: cause.category };
  };
  await inBatches(seedCauses(SEED_ISSUES), CONCURRENCY, createCause);

  /** 해결된 항목의 원인 확정 기록과 원인 노드 링크 */
  const confirmCause = async (issue, key) => {
    const cause = causes[issue.cause];
    if (!cause) return;
    const at = new Date(Date.now() - SEED_ISSUES.indexOf(issue) * DAY_MS).toISOString();
    const saved = await setIssueProperty(
      key,
      seedResolution(issue, cause, at),
      RESOLUTION_PROPERTY,
    );
    if (saved.error) warnOnce(`Some root causes could not be saved (${shortError(saved.error)}).`);
    else if (linkType) {
      const linked = await linkIssues(linkType.name, key, cause.key);
      if (linked.error)
        warnOnce(`Some tickets could not be linked to their cause (${shortError(linked.error)}).`);
    }
  };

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
      warnOnce('Some tickets could not be assigned and were created without an assignee.');
      created = await createIssueRaw(fields);
    }
    if (created.error) {
      warnOnce(
        `Some tickets could not be created (${shortError(created.error)}). Load the demo history again to retry.`,
      );
      return null;
    }

    const owned = await markDemoIssueOwnerOrRollback(created.key, projectKey, 'seed');
    if (owned.error) {
      warnOnce(owned.warning);
      return null;
    }

    if (issue.resolved) {
      const comment = await addComment(created.key, issue.resolutionComment);
      if (comment.error)
        warnOnce(`Some resolution comments could not be added (${shortError(comment.error)}).`);
      if (issue.cause) await confirmCause(issue, created.key);
    }
    keys[issue.id] = created.key;
    return { id: issue.id, key: created.key, summary: issue.summary, resolved: issue.resolved };
  };

  const created = (await inBatches(SEED_ISSUES, CONCURRENCY, createOne)).filter(Boolean);

  const links = created.flatMap((c) => {
    const issue = SEED_ISSUES.find((m) => m.id === c.id);
    return issue.relates.filter((id) => keys[id]).map((id) => [c.key, keys[id]]);
  });
  if (links.length && linkType) {
    const results = await Promise.all(links.map(([a, b]) => linkIssues(linkType.name, a, b)));
    const failed = results.find((r) => r.error);
    if (failed)
      warnOnce(`Some related-ticket links could not be created (${shortError(failed.error)}).`);
  }

  const resolvedNow = await resolvePending();

  return {
    created: created.map((c) => ({ ...c, url: issueUrl(siteUrl, c.key) })),
    total: SEED_ISSUES.length,
    causes: Object.keys(causes).length,
    resolvedNow,
    assignedBy: hasMembers ? 'team' : accountId ? 'you' : 'none',
    teams: teams.map((t) => t.name),
    warnings,
  };
}
