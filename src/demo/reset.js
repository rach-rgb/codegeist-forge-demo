import { DEMO_LABELS } from '../core/constant/demo';
import { deleteIssue, searchIssuesByLabels } from '../services/jira';

/** 한 번에 찾고 지우는 데모 티켓 수 상한 (데모 이력 11건 + 원클릭 데모 이슈에 충분합니다). */
export const DEMO_TICKET_LIMIT = 100;
const DELETE_CONCURRENCY = 4;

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
 * 하나라도 못 지우면 { error } 로 알려 데모 값을 새로 채우지 않게 합니다.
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
      if (result.error) failures.push(`${batch[n]}: ${result.error}`);
      else removed += 1;
    });
  }
  if (failures.length) {
    console.warn('[deleteDemoTickets]', failures.join(' | '));
    return {
      error: `Could not delete ${failures.length} earlier demo ticket(s), so nothing new was created. ${failures[0]}`,
    };
  }
  return { removed };
}
