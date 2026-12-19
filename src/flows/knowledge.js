import { CAUSE_CONFIRMED_LABEL, CAUSE_LABEL } from '../core/constant/knowledge';
import { CAUSE_PROPERTY, RESOLUTION_PROPERTY } from '../core/constant/storage';
import { historyLabels } from '../core/gate/history';
import {
  buildCauseDescription,
  buildCauseProperty,
  buildResolution,
  buildRootCauseComment,
  causeSummary,
  causeTitleOf,
  readCause,
  readResolution,
  sanitizeRootCauseInput,
  summarizeCauseImpact,
  summarizeKnownCauses,
} from '../core/gate/knowledge';
import {
  addComment,
  addLabel,
  createIssue,
  findDoneTransition,
  findRelatesLinkType,
  getIssueProperty,
  getSiteUrl,
  issueUrl,
  linkIssues,
  searchCasesWithProperty,
  searchIssuesWithProperty,
  setIssueProperty,
  transitionIssue,
} from '../services/jira';
import { projectIssueKey } from './tickets';

/**
 * 지식 그래프 흐름: 원인 노드 목록, 사례 티켓의 원인 확정, 판정 게이트의 알려진 원인 찾기.
 * Forge context 를 모르고 값만 받습니다. 단계·규칙·기기 정보는 이슈에 저장된 분석 결과에서 읽습니다.
 */

const fail = (error) => ({ error });
const EMPTY_KNOWN_CAUSES = { items: [], causes: 0, cases: 0, more: false, note: null };

/** 프로젝트의 원인 노드 목록 (이슈 패널 선택용). @returns {{ causes } | { error }} */
export async function listKnownCauses(projectKey) {
  const found = await searchIssuesWithProperty(projectKey, CAUSE_LABEL, CAUSE_PROPERTY);
  if (found.error) return found;
  return {
    causes: found.items.map((item) => {
      const cause = readCause(item.property);
      return {
        key: item.key,
        title: cause?.title ?? causeTitleOf(item.summary),
        category: cause?.category ?? 'unknown',
      };
    }),
  };
}

/** 고른 원인 노드가 이 프로젝트의 원인 노드인지 확인하고 { key, title, category } 로 */
async function existingCause(causeKey, projectKey, issueKey) {
  const key = projectIssueKey(causeKey, projectKey);
  if (!key || key === issueKey) return fail('Pick a known cause from this project.');
  const found = await getIssueProperty(key, CAUSE_PROPERTY);
  const cause = found.error ? null : readCause(found.value);
  return cause
    ? { key, ...cause }
    : fail('That ticket is not a known cause. Pick one from the list.');
}

/** 새 원인 노드: 이슈를 만들고 원인 속성을 붙입니다. */
async function createCause(projectKey, newCause, countermeasure) {
  const made = await createIssue({
    projectKey,
    summary: causeSummary(newCause.title),
    description: buildCauseDescription({ ...newCause, countermeasure }),
    labels: [CAUSE_LABEL],
  });
  if (made.error) return made;
  const saved = await setIssueProperty(made.key, buildCauseProperty(newCause), CAUSE_PROPERTY);
  if (saved.error) {
    console.warn(`[confirmRootCause] could not mark ${made.key} as a known cause: ${saved.error}`);
    return fail(`Created ${made.key}, but could not mark it as a known cause. Try again.`);
  }
  return { key: made.key, ...newCause, warnings: made.warnings };
}

async function linkToCause(issueKey, causeKey) {
  const linkType = await findRelatesLinkType();
  if (!linkType) return fail('Could not read the issue link types');
  return linkIssues(linkType.name, issueKey, causeKey);
}

/**
 * 사례 티켓의 원인을 확정합니다: 원인 노드(기존 또는 새로 만듦) → 원인 확정 속성 → 라벨 → 링크 → 코멘트.
 * 속성 저장까지 실패하면 { error }, 그 뒤(라벨·링크·코멘트)는 실패해도 warnings 로 알립니다.
 * @returns {Promise<{ resolution, cause, warnings } | { error }>}
 */
export async function confirmRootCause({ projectKey, issueKey, input, accountId }) {
  const clean = sanitizeRootCauseInput(input);
  if (clean.error) return clean;

  const markDone = input?.markDone === true;
  const [stored, previous, existing, siteUrl, doneTransitionId] = await Promise.all([
    getIssueProperty(issueKey),
    getIssueProperty(issueKey, RESOLUTION_PROPERTY),
    clean.causeKey ? existingCause(clean.causeKey, projectKey, issueKey) : Promise.resolve(null),
    getSiteUrl(),
    markDone ? findDoneTransition(issueKey) : Promise.resolve(null),
  ]);
  if (stored.error) return stored;
  if (!stored.value?.hits?.length)
    return fail(
      'This issue has no HDMI analysis with a matched rule, so a root cause cannot be recorded.',
    );

  const cause = clean.causeKey
    ? existing
    : await createCause(projectKey, clean.newCause, clean.countermeasure);
  if (cause.error) return cause;
  const warnings = [...(cause.warnings ?? [])];

  const resolution = buildResolution({
    cause,
    countermeasure: clean.countermeasure,
    verified: clean.verified,
    stored: stored.value,
    accountId,
  });
  const saved = await setIssueProperty(issueKey, resolution, RESOLUTION_PROPERTY);
  if (saved.error) {
    console.warn(`[confirmRootCause] could not save the root cause of ${issueKey}: ${saved.error}`);
    return fail('Could not save the root cause. Try again.');
  }

  const alreadyLinked = readResolution(previous.value)?.causeKey === cause.key;
  const [labelled, linked, comment, moved] = await Promise.all([
    addLabel(issueKey, CAUSE_CONFIRMED_LABEL),
    alreadyLinked ? { ok: true } : linkToCause(issueKey, cause.key),
    addComment(issueKey, buildRootCauseComment(resolution)),
    markDone && doneTransitionId
      ? transitionIssue(issueKey, doneTransitionId)
      : Promise.resolve(null),
  ]);
  if (labelled.error)
    warnings.push(`${labelled.error}. Later tickets will not see this one as a known cause.`);
  if (linked.error) warnings.push(`Could not link this ticket to ${cause.key} (${linked.error}).`);
  if (comment.error) warnings.push(comment.error);

  let movedToDone = false;
  if (markDone) {
    if (!doneTransitionId) {
      warnings.push(
        'No transition into a done status was found, so this ticket was not moved to done.',
      );
    } else if (moved?.error) {
      warnings.push(`Could not move this ticket to done (${moved.error}).`);
    } else {
      movedToDone = true;
    }
  }

  return {
    resolution: readResolution(resolution),
    cause: {
      key: cause.key,
      title: cause.title,
      category: cause.category,
      url: issueUrl(siteUrl, cause.key),
      created: !clean.causeKey,
    },
    movedToDone,
    warnings,
  };
}

/**
 * 판정 게이트의 알려진 원인: 같은 단계에서 원인이 확정된 사례를 원인 노드별로 묶습니다.
 * 실패해도 판정 게이트는 계속합니다.
 * @param teams Teamwork Graph 팀 (고친 사람의 지금 담당 수)
 */
export async function findKnownCauses(analysis, projectKey, { teams = [] } = {}) {
  const stageLabels = historyLabels(analysis);
  if (!stageLabels.length) return EMPTY_KNOWN_CAUSES;
  const found = await searchCasesWithProperty(
    projectKey,
    [CAUSE_CONFIRMED_LABEL, ...stageLabels],
    RESOLUTION_PROPERTY,
  );
  if (found.error) {
    console.warn(`[getDecision] known cause search failed: ${found.error}`);
    return { ...EMPTY_KNOWN_CAUSES, note: 'Could not load the known causes.' };
  }
  const siteUrl = found.items.length ? await getSiteUrl() : null;
  const cases = found.items
    .map((item) => {
      const resolution = readResolution(item.property);
      if (!resolution) return null;
      return {
        key: item.key,
        url: issueUrl(siteUrl, item.key),
        causeUrl: issueUrl(siteUrl, resolution.causeKey),
        assignee: item.assignee,
        resolution,
      };
    })
    .filter(Boolean);
  return {
    ...summarizeKnownCauses(cases, { analysis, header: analysis.header, teams }),
    more: found.more,
    note: null,
  };
}

/** 이슈 패널용: 이 이슈의 원인 확정 기록과, 이 이슈가 원인 노드면 그 원인과 영향 범위 요약 */
export async function readKnowledge(issueKey, projectKey = null) {
  const [resolution, cause] = await Promise.all([
    getIssueProperty(issueKey, RESOLUTION_PROPERTY),
    getIssueProperty(issueKey, CAUSE_PROPERTY),
  ]);
  const parsedCause = cause.error ? null : readCause(cause.value);
  let impact = null;
  if (parsedCause && projectKey) {
    const [found, siteUrl] = await Promise.all([
      searchCasesWithProperty(projectKey, [CAUSE_CONFIRMED_LABEL], RESOLUTION_PROPERTY),
      getSiteUrl(),
    ]);
    if (!found.error) {
      const cases = found.items
        .map((item) => {
          const parsed = readResolution(item.property);
          if (!parsed) return null;
          return {
            key: item.key,
            url: issueUrl(siteUrl, item.key),
            summary: item.summary,
            done: item.done,
            resolution: parsed,
          };
        })
        .filter(Boolean);
      impact = summarizeCauseImpact(issueKey, cases);
    }
  }
  return {
    resolution: resolution.error ? null : readResolution(resolution.value),
    cause: parsedCause,
    impact,
  };
}
