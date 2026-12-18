import {
  DEMO_LABELS,
  DEMO_OWNER_APP,
  DEMO_OWNER_KINDS,
  DEMO_OWNER_PROPERTY,
  DEMO_OWNER_VERSION,
} from '../core/constant/demo';
import { deleteIssue, setIssueProperty } from '../services/jira';

const normalizeProjectKey = (projectKey) =>
  String(projectKey ?? '')
    .trim()
    .toUpperCase();

/** 데모 이슈에 기록할 소유권 속성 값. kind 는 seed / cause / sample 중 하나여야 합니다. */
export function buildDemoOwner(projectKey, kind) {
  if (!DEMO_OWNER_KINDS.includes(kind)) {
    throw new Error(`Invalid demo owner kind: ${kind}`);
  }
  return {
    owner: DEMO_OWNER_APP,
    version: DEMO_OWNER_VERSION,
    projectKey: normalizeProjectKey(projectKey),
    managed: true,
    kind,
  };
}

/** 조회한 hdmi-demo-owner 속성이 이 앱·버전·프로젝트의 관리 대상인지 검증합니다. */
export function isOwnedDemoProperty(value, projectKey) {
  const expectedProject = normalizeProjectKey(projectKey);
  if (!expectedProject || !value || typeof value !== 'object') return false;
  return (
    value.owner === DEMO_OWNER_APP &&
    value.version === DEMO_OWNER_VERSION &&
    value.projectKey === expectedProject &&
    value.managed === true
  );
}

/**
 * 데모 삭제 대상 여부를 최종 검증합니다.
 * 현재 프로젝트, 데모 라벨, 소유권 속성(owner/version/projectKey/managed)을 모두 만족해야 true.
 */
export function isDeletableDemoIssue(item, projectKey, propertyValue) {
  const expectedProject = normalizeProjectKey(projectKey);
  if (!expectedProject || !item?.key) return false;
  const issueKey = String(item.key).trim().toUpperCase();
  if (!issueKey.startsWith(`${expectedProject}-`)) return false;
  if (item.projectKey && normalizeProjectKey(item.projectKey) !== expectedProject) return false;
  if (!Array.isArray(item.labels) || !item.labels.some((label) => DEMO_LABELS.includes(label))) {
    return false;
  }
  return isOwnedDemoProperty(propertyValue, expectedProject);
}

/** 이슈에 데모 소유권 속성을 기록합니다. */
export function markDemoIssueOwner(issueKey, projectKey, kind) {
  return setIssueProperty(issueKey, buildDemoOwner(projectKey, kind), DEMO_OWNER_PROPERTY);
}

/**
 * 신규 데모 이슈에 소유권 속성을 기록합니다.
 * 기록에 실패하면 즉시 이슈를 롤백 삭제하고, 롤백 성공 여부에 따라 명확한 경고를 돌려줍니다.
 * @returns {Promise<{ ok: true } | { error: string, rolledBack: boolean, warning: string }>}
 */
export async function markDemoIssueOwnerOrRollback(issueKey, projectKey, kind) {
  const saved = await markDemoIssueOwner(issueKey, projectKey, kind);
  if (!saved.error) return { ok: true };
  const removed = await deleteIssue(issueKey);
  if (!removed.error || removed.status === 404) {
    return {
      error: saved.error,
      rolledBack: true,
      warning: `Could not record demo ownership on ${issueKey} (${saved.error}). The issue was automatically deleted.`,
    };
  }
  return {
    error: saved.error,
    rolledBack: false,
    warning: `Could not record demo ownership on ${issueKey} (${saved.error}), and automatic rollback delete failed (${removed.error}). Please delete ${issueKey} manually.`,
  };
}
