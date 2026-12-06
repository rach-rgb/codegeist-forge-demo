import { DEMO_LABELS } from '../core/constant/demo';
import { deleteIssue, searchIssuesByLabels } from '../services/jira';

/** 한 번에 찾고 지우는 데모 티켓 수 상한 (데모 이력 12건과 원인 티켓 9건에 충분합니다). */
const DEMO_TICKET_LIMIT = 100;
const DELETE_CONCURRENCY = 4;
/** 삭제 권한이 없을 때 (Jira 는 403) */
const NO_DELETE_PERMISSION =
  'You need the "Delete issues" permission in this project to replace the demo data. Ask a project admin to grant it, or delete the earlier demo tickets yourself.';

/** 이 프로젝트에서 앱이 데모용으로 만든 티켓 (DEMO_LABELS 라벨이 붙은 것만). @returns {{ keys } | { error }} */
async function findDemoTickets(projectKey) {
  const found = await searchIssuesByLabels(projectKey, DEMO_LABELS, DEMO_TICKET_LIMIT);
  return found.error ? found : { keys: found.items.map((item) => item.key) };
}

/** 지워질 데모 티켓 수 (확인 문구용). */
export async function countDemoTickets(projectKey) {
  const found = await findDemoTickets(projectKey);
  return found.error ? found : { count: found.keys.length };
}

/**
 * 데모 티켓을 지웁니다. 이슈 속성(분석 결과·판정 기록)은 이슈와 함께 사라집니다.
 * - 404(이미 없음)는 지운 것으로 봅니다. 방금 지운 이슈가 검색 색인에 잠시 남아 있을 때도 그렇습니다.
 * - 하나라도 못 지우면 { error } 로 알려, 화면이 데모 값을 새로 채우지 않게 합니다.
 *   다시 누르면 남은 티켓부터 지웁니다.
 * @returns {Promise<{ removed: number } | { error }>}
 */
export async function deleteDemoTickets(projectKey) {
  const found = await findDemoTickets(projectKey);
  if (found.error) return found;
  let removed = 0;
  const failures = [];
  for (let i = 0; i < found.keys.length; i += DELETE_CONCURRENCY) {
    const batch = found.keys.slice(i, i + DELETE_CONCURRENCY);
    const results = await Promise.all(batch.map((key) => deleteIssue(key)));
    results.forEach((result, n) => {
      if (result.error && result.status !== 404)
        failures.push({ key: batch[n], status: result.status, error: result.error });
      else removed += 1;
    });
  }
  if (failures.length) {
    console.warn('[deleteDemoTickets]', failures.map((f) => `${f.key}: ${f.error}`).join(' | '));
    const reason = failures.some((f) => f.status === 403)
      ? NO_DELETE_PERMISSION
      : `${failures[0].key}: ${failures[0].error}`;
    return {
      error: `Could not delete ${failures.length} of ${found.keys.length} earlier demo ticket(s), so nothing new was created. ${reason}`,
    };
  }
  return { removed };
}
