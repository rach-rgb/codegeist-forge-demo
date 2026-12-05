import { TRACKING_LABEL } from '../core/analysis/ticket';
import { STATUS_CATEGORY } from '../core/constant/cases';
import { verdictSummary } from '../core/gate/verdict';
import { getSiteUrl, issueUrl, searchTrackedIssues, TRACKED_CASES_LIMIT } from '../services/jira';

/**
 * 진행 트래커: 이 앱이 만든 티켓(TRACKING_LABEL)을 최근 업데이트 순으로 모아
 * 상태·담당자와 판정 기록 요약(근거 횟수, 팀, 마지막 결정·재현 결과)을 붙입니다. Jira 에 쓰지 않습니다.
 * @returns {Promise<{ items } | { error }>}
 */
export async function trackedCases({ projectKey, limit = TRACKED_CASES_LIMIT }) {
  const [found, siteUrl] = await Promise.all([
    searchTrackedIssues(projectKey, TRACKING_LABEL, limit),
    getSiteUrl(),
  ]);
  if (found.error) return found;
  return {
    items: found.items.map(({ verdict, ...issue }) => {
      const summary = verdictSummary(verdict);
      return {
        ...issue,
        url: issueUrl(siteUrl, issue.key),
        done: issue.statusCategory === STATUS_CATEGORY.DONE,
        reproCount: summary.reproCount,
        team: summary.team,
        lastDecision: summary.lastDecision,
        lastOutcome: summary.lastOutcome,
      };
    }),
  };
}
