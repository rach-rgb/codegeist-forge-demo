import { analyzeAndValidate } from '../core/analysis';
import {
  DECISION_LABELS,
  holdHints,
  matchDuplicates,
  overrideError,
  recommendFromRule,
  ruleRecommendation,
} from '../core/gate/recommend';
import { isCaseSummary } from '../core/analysis/ticket';
import {
  countResolvers,
  historyLabels,
  rankHistory,
  rankTeamsByHistory,
  shortNote,
} from '../core/gate/history';
import {
  filterOpenKeys,
  getLastCommentText,
  getSiteUrl,
  issueUrl,
  searchOpenAssignedIssues,
  searchOpenIssuesByLabels,
  searchResolvedIssuesByLabels,
} from '../services/jira';
import { getTeamContext, MAX_WORK_ITEMS } from '../services/teamworkGraph';
import { findKnownCauses } from './knowledge';
import { DUPLICATE_SEARCH_LIMIT, HISTORY_SHOWN, HISTORY_WITH_NOTES } from '../core/constant/gate';
import { VERDICT } from '../core/constant/verdict';
import { ruleTicketLabel, stageTicketLabel } from '../core/constant/labels';

/**
 * 판정 게이트 서비스. Forge 리졸버 context 를 모르고 값만 받으므로
 * 프로젝트 페이지 리졸버와 Rovo action 이 같은 흐름을 부를 수 있습니다. Jira 에 쓰지 않습니다.
 */

const duplicateLabels = (analysis) => {
  const primary = analysis.hits[0];
  return primary ? [stageTicketLabel(primary.stage), ruleTicketLabel(primary.id)] : [];
};

/**
 * 중복 후보 찾기: Teamwork Graph(프로젝트 최근 작업 항목 MAX_WORK_ITEMS 건 중 같은 요약 접두어)에서 찾으면 그것을 쓰고,
 * 실패하거나 일치가 없으면 JQL(같은 라벨의 열린 이슈)로 확인합니다.
 * 방금 만든 티켓은 Teamwork Graph 에 늦게 나타나고, 오래된 열린 티켓은 최근 MAX_WORK_ITEMS 건 밖에 있을 수 있기 때문입니다.
 */
async function findDuplicates(analysis, projectKey, twg) {
  if (twg.items?.length) {
    const candidates = matchDuplicates(analysis, twg.items);
    // Teamwork Graph 는 상태 이름만 주므로, 완료 여부는 Jira 의 상태 범주(statusCategory)로 확인합니다.
    const open = await filterOpenKeys(candidates.map((item) => item.key));
    if (open.error) console.warn(`[getDecision] open-status check failed: ${open.error}`);
    const items = open.error ? [] : candidates.filter((item) => open.keys.has(item.key));
    if (items.length)
      return {
        source: 'twg',
        items,
        note: `Checked up to the ${MAX_WORK_ITEMS} most recently updated items in this project`,
      };
  }
  if (twg.error) console.warn(`[getDecision] Teamwork Graph unavailable: ${twg.error}`);
  const [jql, siteUrl] = await Promise.all([
    searchOpenIssuesByLabels(projectKey, duplicateLabels(analysis)),
    getSiteUrl(),
  ]);
  if (jql.error) {
    console.warn(`[getDecision] duplicate search fallback failed: ${jql.error}`);
    return {
      source: null,
      items: [],
      note: 'Could not check this project for open duplicates.',
    };
  }
  const capped =
    jql.items.length >= DUPLICATE_SEARCH_LIMIT
      ? ` (showing the latest ${DUPLICATE_SEARCH_LIMIT})`
      : '';
  return {
    source: 'jql',
    items: jql.items.map((item) => ({ ...item, url: issueUrl(siteUrl, item.key) })),
    note: `${
      twg.items?.length
        ? `No match among up to the ${MAX_WORK_ITEMS} most recently updated items, so open issues of this project with the same stage and rule were checked`
        : 'Checked open issues of this project with the same stage and rule'
    }${capped}`,
  };
}

/**
 * 해결 이력: 같은 단계의 완료된 티켓(같은 규칙 먼저)과 해결자, 앞의 몇 건은 마지막 코멘트(조치)까지.
 * 실패해도 판정 게이트는 계속합니다.
 */
async function findHistory(analysis, projectKey) {
  const labels = historyLabels(analysis);
  if (!labels.length) return { items: [], resolvers: [], note: null };
  const found = await searchResolvedIssuesByLabels(projectKey, labels);
  if (found.error) {
    console.warn(`[getDecision] history search failed: ${found.error}`);
    return { items: [], resolvers: [], note: 'Could not load the resolution history.' };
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
    note: 'Resolved tickets of the same stage, same rule first',
  };
}

/**
 * 팀원마다 지금 맡은 열린 HDMI 사례 티켓 수(hdmiLoad)를 붙입니다.
 * 끝난 티켓은 현재 부하가 아니므로 세지 않고, 다 세지 못하면 null 로 둡니다.
 */
async function withCaseLoad(teams) {
  const ids = teams.flatMap((t) => (t.members ?? []).map((m) => m.accountId)).filter(Boolean);
  const found = await searchOpenAssignedIssues([...new Set(ids)]);
  if (found.error || found.more)
    console.warn(`[getDecision] assigned ticket count skipped: ${found.error ?? 'too many'}`);
  const counted = !found.error && !found.more;
  const cases = counted ? found.items.filter((item) => isCaseSummary(item.summary)) : [];
  return teams.map((team) => ({
    ...team,
    members: (team.members ?? []).map((m) => ({
      ...m,
      hdmiLoad:
        counted && m.accountId
          ? cases.filter((item) => item.accountId === m.accountId).length
          : null,
    })),
  }));
}

/**
 * 판정 게이트 한 번 실행: 규칙 추천 + Teamwork Graph 맥락 + 해결 이력 + 알려진 원인(지식 그래프).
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
  if (analysis.verdict === VERDICT.NORMAL) {
    const rule = ruleRecommendation(analysis);
    return {
      analysis,
      gate: {
        recommendation: recommendFromRule(rule),
        rule,
        duplicates: { source: null, items: [], note: null },
        history: { items: [], resolvers: [], note: null },
        knownCauses: { items: [], causes: 0, cases: 0, more: false, note: null },
        teams: [],
        holdHints: [],
      },
    };
  }

  const [twg, history] = await Promise.all([
    getTeamContext({ cloudId, projectId }),
    findHistory(analysis, projectKey),
  ]);
  const loaded = await withCaseLoad(twg.teams ?? []);
  const [duplicates, knownCauses] = await Promise.all([
    findDuplicates(analysis, projectKey, twg),
    findKnownCauses(analysis, projectKey, { teams: loaded }),
  ]);
  // 같은 단계를 실제로 해결해 본 팀원이 많은 팀을 앞으로 (teams[0] 이 담당 팀 추천)
  const teams = rankTeamsByHistory(loaded, history.resolvers);
  const rule = ruleRecommendation(analysis, duplicates.items);
  const recommendation = recommendFromRule(rule, teams);

  return {
    analysis,
    gate: {
      recommendation,
      rule,
      duplicates,
      history,
      knownCauses,
      teams,
      teamworkGraphError: twg.error ?? null,
      holdHints: holdHints(analysis),
      decisions: DECISION_LABELS,
    },
  };
}

/**
 * Jira 에 쓰기 직전에 서버에서 판정 게이트를 다시 돌립니다. 화면이 보낸 판정 결과는 믿지 않습니다.
 * 사람이 고른 결정(chosen)이 서버 권고와 다르면 override 가 true 일 때만 진행합니다 (사람이 권고를 보고 바꾼 경우).
 * @param {{ text, projectKey, projectId?, cloudId?, chosen: string, override?: boolean }} input
 * @returns {Promise<{ analysis, gate } | { error, gate }>} 막히면 화면이 새 권고를 보여줄 수 있게 gate 를 같이 돌려줍니다.
 */
export async function confirmGate({ chosen, override, ...input }) {
  const { analysis, gate } = await runGate(input);
  const error = overrideError(gate.recommendation, chosen, override);
  return error ? { error, gate } : { analysis, gate };
}
