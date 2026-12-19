import { DEMO_LABELS, DEMO_OWNER_PROPERTY } from '../core/constant/demo';
import { deleteIssue, getIssueProperty, searchIssuesByLabels } from '../services/jira';
import { isDeletableDemoIssue } from './ownership';

/** 한 번에 찾고 지우는 데모 티켓의 페이지 수 (페이지당 100건). 넘으면 more 로 알립니다. */
const DEMO_TICKET_PAGES = 5;
const READ_CONCURRENCY = 8;
const DELETE_CONCURRENCY = 4;
/** 삭제 권한이 없을 때 (Jira 는 403) */
const NO_DELETE_PERMISSION =
  'You need the "Delete issues" permission in this project to replace the demo data. Ask a project admin to grant it, or delete the earlier demo tickets yourself.';

/**
 * 이 프로젝트에서 앱이 데모용으로 만든 티켓 중 삭제 가능한 것만 찾습니다.
 * - 라벨만 일치하는 것이 아니라 hdmi-demo-owner 소유권 속성(owner/version/projectKey/managed)까지 모두 확인합니다.
 * - 소유권 속성 조회가 한 건이라도 실패하면(권한 오류 포함) 전체 삭제를 중단합니다 (Fail-Closed).
 * - 소유권 속성이 없는 기존 버전 데모 티켓은 unmanaged 로 분류해 자동 삭제하지 않습니다.
 * @returns {Promise<{ keys: string[], unmanaged: string[] } | { error: string }>}
 */
async function findDemoTickets(projectKey) {
  const found = await searchIssuesByLabels(projectKey, DEMO_LABELS, {
    maxPages: DEMO_TICKET_PAGES,
  });
  if (found.error) return found;

  const keys = [];
  const unmanaged = [];
  for (let i = 0; i < found.items.length; i += READ_CONCURRENCY) {
    const batch = found.items.slice(i, i + READ_CONCURRENCY);
    const props = await Promise.all(
      batch.map((item) => getIssueProperty(item.key, DEMO_OWNER_PROPERTY)),
    );
    for (let n = 0; n < batch.length; n += 1) {
      const item = batch[n];
      const prop = props[n];
      if (prop.error) {
        return {
          error: `Could not verify ownership of ${item.key} (${prop.error}). Demo ticket deletion was aborted to avoid deleting unmanaged tickets.`,
        };
      }
      if (isDeletableDemoIssue(item, projectKey, prop.value)) keys.push(item.key);
      else unmanaged.push(item.key);
    }
  }
  return { keys, unmanaged, more: found.more };
}

/** 지워질 데모 티켓 수 (확인 문구용). 소유권 속성이 없는 기존 데모 티켓이 있으면 unmanaged 로 알립니다. */
export async function countDemoTickets(projectKey) {
  const found = await findDemoTickets(projectKey);
  if (found.error) return found;
  return {
    count: found.keys.length,
    ...(found.unmanaged.length ? { unmanaged: found.unmanaged.length } : {}),
    ...(found.more ? { more: true } : {}),
  };
}

/**
 * 데모 티켓을 지웁니다. 이슈 속성(분석 결과·판정 기록·소유권)은 이슈와 함께 사라집니다.
 * - 404(이미 없음)는 지운 것으로 봅니다. 방금 지운 이슈가 검색 색인에 잠시 남아 있을 때도 그렇습니다.
 * - 하나라도 못 지우면 { error } 로 알려, 화면이 데모 값을 새로 채우지 않게 합니다.
 *   다시 누르면 남은 티켓부터 지웁니다.
 * @returns {Promise<{ removed: number, skippedUnmanaged?: number } | { error: string }>}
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
  if (found.more)
    return {
      error: `Deleted ${removed} demo ticket(s), but more remain. Press the button again to delete the rest; nothing new was created.`,
    };
  return {
    removed,
    ...(found.unmanaged.length ? { skippedUnmanaged: found.unmanaged.length } : {}),
  };
}
