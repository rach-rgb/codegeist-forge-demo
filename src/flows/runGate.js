import { analyzeAndValidate } from '../core/analysis';
import {
  DECISION_LABELS,
  holdHints,
  matchDuplicates,
  mergeJudgement,
  ruleRecommendation,
} from '../core/gate/recommend';
import {
  countResolvers,
  HISTORY_SHOWN,
  HISTORY_WITH_NOTES,
  historyLabels,
  rankHistory,
  rankTeamsByHistory,
  shortNote,
} from '../core/gate/history';
import {
  getLastCommentText,
  getSiteUrl,
  issueUrl,
  searchOpenIssuesByLabels,
  searchResolvedIssuesByLabels,
} from '../services/jira';
import { judge } from '../services/judge';
import { getTeamContext, PAGE_SIZE } from '../services/teamworkGraph';

/**
 * 판정 게이트 서비스. Forge 리졸버 context 를 모르고 값만 받으므로
 * 프로젝트 페이지 리졸버와 Rovo action 이 같은 흐름을 부를 수 있습니다. Jira 에 쓰지 않습니다.
 */

const CLOSED_STATUS = /done|closed|resolved|완료|닫힘|해결/i;

const duplicateLabels = (analysis) => {
  const primary = analysis.hits[0];
  return primary ? [`stage-${primary.stage}`, `rule-${primary.id.toLowerCase()}`] : [];
};

/** Teamwork Graph 결과를 JQL 로 보완하는 이유 (화면 안내 앞부분) */
function fallbackReason(twg) {
  if (twg.error) return `Teamwork Graph is unavailable (${twg.error}), so`;
  if (twg.items?.length)
    return `No match among the ${PAGE_SIZE} most recently updated items in Teamwork Graph (new tickets can take a while to appear there), so`;
  return 'Teamwork Graph returned nothing, so';
}

/**
 * 중복 후보 찾기: Teamwork Graph(프로젝트 최근 작업 항목 25건 중 같은 요약 접두어)에서 찾으면 그것을 쓰고,
 * 실패하거나 일치가 없으면 JQL(같은 라벨의 열린 이슈)로 확인합니다.
 * 방금 만든 티켓은 Teamwork Graph 에 늦게 나타나고, 오래된 열린 티켓은 최근 25건 밖에 있을 수 있기 때문입니다.
 */
export async function findDuplicates(analysis, projectKey, twg) {
  if (twg.items?.length) {
    const items = matchDuplicates(analysis, twg.items).filter(
      (i) => !CLOSED_STATUS.test(i.status ?? ''),
    );
    if (items.length)
      return {
        source: 'twg',
        items,
        note: `Teamwork Graph · among the ${PAGE_SIZE} most recently updated items in this project`,
      };
  }
  const reason = fallbackReason(twg);
  const [jql, siteUrl] = await Promise.all([
    searchOpenIssuesByLabels(projectKey, duplicateLabels(analysis)),
    getSiteUrl(),
  ]);
  if (jql.error) {
    console.warn(`[getDecision] JQL fallback failed: ${jql.error}`);
    return {
      source: null,
      items: [],
      note: `${reason} a JQL search was tried and failed: ${jql.error}`,
    };
  }
  return {
    source: 'jql',
    items: jql.items.map((item) => ({ ...item, url: issueUrl(siteUrl, item.key) })),
    note: `${reason} found with JQL (open issues with the same stage and rule labels)`,
  };
}

/**
 * 해결 이력: 같은 단계의 완료된 티켓(같은 규칙 먼저)과 해결자, 앞의 몇 건은 마지막 코멘트(조치)까지.
 * 실패해도 판정 게이트는 계속합니다.
 */
export async function findHistory(analysis, projectKey) {
  const labels = historyLabels(analysis);
  if (!labels.length) return { items: [], resolvers: [], note: null };
  const found = await searchResolvedIssuesByLabels(projectKey, labels);
  if (found.error) {
    console.warn(`[getDecision] history search failed: ${found.error}`);
    return { items: [], resolvers: [], note: found.error };
  }
  const ranked = rankHistory(analysis, found.items);
  const shown = ranked.slice(0, HISTORY_SHOWN);
  const [siteUrl, notes] = await Promise.all([
    getSiteUrl(),
    Promise.all(shown.slice(0, HISTORY_WITH_NOTES).map((item) => getLastCommentText(item.key))),
  ]);
  return {
    items: shown.map((item, i) => ({
      ...item,
      url: issueUrl(siteUrl, item.key),
      note: shortNote(notes[i]),
    })),
    resolvers: countResolvers(ranked),
    total: ranked.length,
    note: `Done tickets of the same stage (${labels.join(', ')}), same rule first`,
  };
}

const judgeView = (judgement) => ({
  provider: judgement.provider,
  status: judgement.provider === 'none' ? 'off' : judgement.error ? 'error' : 'ok',
  error: judgement.error ?? null,
  model: judgement.model ?? null,
  threshold: judgement.threshold,
  answers: judgement.answers ?? null,
});

/**
 * 판정 게이트 한 번 실행: 규칙 추천 + Teamwork Graph 맥락 + 해결 이력 + (설정된 경우) Jev.
 * @param {{ text: string, projectKey: string, projectId?: string, cloudId?: string, analysis?: object }} input
 * @returns {Promise<{ analysis, gate }>}
 */
export async function runGate({
  text,
  projectKey,
  projectId,
  cloudId,
  analysis = analyzeAndValidate(text),
}) {
  if (analysis.verdict === 'normal') {
    const rule = ruleRecommendation(analysis);
    return {
      analysis,
      gate: {
        recommendation: mergeJudgement(rule, null),
        rule,
        judge: { provider: 'skipped' },
        duplicates: { source: null, items: [], note: null },
        history: { items: [], resolvers: [], note: null },
        teams: [],
        holdHints: [],
      },
    };
  }

  const [twg, history] = await Promise.all([
    getTeamContext({ cloudId, projectId }),
    findHistory(analysis, projectKey),
  ]);
  const duplicates = await findDuplicates(analysis, projectKey, twg);
  // 같은 단계를 실제로 해결해 본 팀원이 많은 팀을 앞으로 (teams[0] 이 담당 팀 추천)
  const teams = rankTeamsByHistory(twg.teams ?? [], history.resolvers);
  const rule = ruleRecommendation(analysis, duplicates.items);
  const judgement = await judge(analysis, { duplicates: duplicates.items, teams });
  const recommendation = mergeJudgement(rule, judgement, {
    threshold: judgement.threshold,
    duplicates: duplicates.items,
    teams,
  });

  return {
    analysis,
    gate: {
      recommendation,
      rule,
      judge: judgeView(judgement),
      duplicates,
      history,
      teams,
      teamworkGraphError: twg.error ?? null,
      holdHints: holdHints(analysis),
      decisions: DECISION_LABELS,
    },
  };
}
