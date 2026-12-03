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

/** 한 번에 만드는 이슈 수. 리졸버 시간 제한 안에 끝나도록 나눠서 병렬로 만듭니다. */
const CONCURRENCY = 4;

async function inBatches(items, size, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    results.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return results;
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
 * - 해결된 항목: 원인·조치 코멘트를 달고 완료 상태로 전환합니다.
 * - relates 항목끼리 "Relates" 링크를 겁니다.
 * 중간에 시간 제한 등으로 끊겨도 다시 누르면 남은 항목만 만듭니다.
 */
export async function loadDemoHistory({ projectKey, cloudId, projectId, accountId }) {
  const existing = await searchIssuesByLabel(projectKey, SEED_LABEL);
  if (existing.error) return existing;
  const keys = existingSeedKeys(existing.items);
  const missing = SEED_ISSUES.filter((issue) => !keys[issue.id]);
  const existingCount = SEED_ISSUES.length - missing.length;
  if (!missing.length) {
    return { created: [], existing: existingCount, total: SEED_ISSUES.length, assignedBy: null, warnings: [] };
  }

  const meta = await getCreateMeta(projectKey);
  if (meta.error) return meta;
  if (!meta.support.labels) {
    return { error: '이 프로젝트는 라벨을 지원하지 않아 데모 이력을 만들 수 없습니다 (중복 후보·해결 이력이 라벨로 찾습니다).' };
  }

  const twg = await getTeamContext({ cloudId, projectId, includeItems: false });
  const teams = twg.teams ?? [];
  const hasMembers = teams.some((t) => (t.members ?? []).some((m) => m.accountId));
  const assignees = planAssignees(missing, teams, accountId ?? null);

  const warnings = [];
  const warnOnce = (message) => {
    if (!warnings.includes(message)) warnings.push(message);
  };
  // 완료 전환 id 는 첫 이슈에서 한 번만 찾습니다 (병렬로 만들므로 Promise 를 공유).
  let doneTransition = null;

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
      warnOnce('일부 이슈는 담당자를 지정할 수 없어 담당자 없이 만들었습니다 (팀원에게 이 프로젝트의 담당 권한이 있는지 확인하세요).');
      created = await createIssueRaw(fields);
    }
    if (created.error) {
      warnOnce(`이슈를 만들지 못한 항목이 있습니다 (${created.error}). 다시 누르면 남은 항목만 만듭니다.`);
      return null;
    }

    if (issue.resolved) {
      const comment = await addComment(created.key, issue.resolutionComment);
      if (comment.error) warnOnce(`해결 코멘트를 달지 못한 항목이 있습니다 (${comment.error}).`);
      if (!doneTransition) doneTransition = findDoneTransition(created.key);
      const transitionId = await doneTransition;
      if (transitionId) {
        const moved = await transitionIssue(created.key, transitionId);
        if (moved.error) warnOnce(`완료로 바꾸지 못한 항목이 있습니다 (${moved.error}). 직접 완료 처리해 주세요.`);
      } else {
        warnOnce('완료 상태로 가는 전환을 찾지 못해 해결된 항목도 열린 상태로 남았습니다. 직접 완료 처리해 주세요.');
      }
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
    if (!linkType) warnOnce('이슈 링크 유형을 읽지 못해 관련 티켓 링크를 걸지 않았습니다.');
    else {
      const results = await Promise.all(links.map(([a, b]) => linkIssues(linkType.name, a, b)));
      const failed = results.find((r) => r.error);
      if (failed) warnOnce(`관련 티켓 링크 일부를 걸지 못했습니다 (${failed.error}).`);
    }
  }

  const siteUrl = await getSiteUrl();
  return {
    created: created.map((c) => ({ ...c, url: issueUrl(siteUrl, c.key) })),
    existing: existingCount,
    total: SEED_ISSUES.length,
    assignedBy: hasMembers ? 'team' : accountId ? 'you' : 'none',
    teams: teams.map((t) => t.name),
    warnings,
  };
}
