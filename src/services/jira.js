import api, { route } from '@forge/api';

/** Jira REST 호출. 모두 사용자 권한(asUser)으로 실행합니다. */

export const ANALYSIS_PROPERTY = 'hdmi-analysis';
/** 판정 기록(결정·판단 제공자·Verdict). 같은 이슈에 계속 덧붙입니다. */
export const VERDICT_PROPERTY = 'hdmi-verdict';
export const DUPLICATE_SEARCH_LIMIT = 25;
const PREFERRED_ISSUE_TYPES = ['Bug', '버그', 'Task', '작업'];

const jira = (path, options) => api.asUser().requestJira(path, options);
const jsonBody = (body) => ({
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

async function errorText(response) {
  try {
    const body = await response.json();
    const messages = [...(body.errorMessages ?? []), ...Object.values(body.errors ?? {})];
    if (messages.length) return messages.join('; ');
  } catch {
    // 본문이 JSON 이 아니면 상태 코드만 씁니다.
  }
  return `HTTP ${response.status}`;
}

/** 프로젝트에서 만들 수 있는 이슈 유형 중 Bug → Task → 첫 번째(하위 작업 제외) 순으로 고릅니다. */
export function pickIssueType(issueTypes = []) {
  const candidates = issueTypes.filter((t) => !t.subtask);
  for (const name of PREFERRED_ISSUE_TYPES) {
    const found = candidates.find((t) => t.name?.toLowerCase() === name.toLowerCase());
    if (found) return found;
  }
  return candidates[0] ?? null;
}

/** 이슈 유형의 필드 목록에서 priority·labels 지원 여부와 우선순위 값을 찾습니다. */
export function readFieldSupport(fields = []) {
  const byId = Object.fromEntries(fields.map((f) => [f.fieldId ?? f.key, f]));
  return {
    labels: Boolean(byId.labels),
    priorities: byId.priority ? (byId.priority.allowedValues ?? []).map((p) => p.name) : null,
  };
}

export async function getCreateMeta(projectKey) {
  const typesRes = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  if (!typesRes.ok) {
    return { error: `이슈 유형을 읽지 못했습니다 (${await errorText(typesRes)})` };
  }
  const typesBody = await typesRes.json();
  const issueType = pickIssueType(typesBody.issueTypes ?? typesBody.values ?? []);
  if (!issueType) {
    return { error: '이 프로젝트에서 만들 수 있는 이슈 유형이 없습니다.' };
  }

  const fieldsRes = await jira(
    route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes/${issueType.id}`
  );
  let fields = [];
  if (fieldsRes.ok) {
    const fieldsBody = await fieldsRes.json();
    fields = fieldsBody.fields ?? fieldsBody.values ?? [];
  }
  return { issueType, support: readFieldSupport(fields) };
}

/**
 * 사이트 주소(https://site.atlassian.net)로 /browse 링크를 만듭니다.
 * Forge 에서 받은 REST 응답의 self 는 api.atlassian.com 주소라 쓰지 않습니다.
 */
export function issueUrl(baseUrl, key) {
  const match = String(baseUrl ?? '').match(/^(https?:\/\/[^/]+)/);
  return match ? `${match[1]}/browse/${key}` : `/browse/${key}`;
}

/** 사이트 주소. 못 읽으면 null (그러면 상대 링크를 씁니다). */
export async function getSiteUrl() {
  try {
    const res = await jira(route`/rest/api/3/serverInfo`);
    if (!res.ok) return null;
    return (await res.json()).baseUrl ?? null;
  } catch {
    return null;
  }
}

/**
 * 이슈를 만듭니다. 프로젝트가 priority·labels 를 지원하지 않으면 해당 필드는 빼고 경고로 알립니다.
 * @returns {Promise<{ key, url, issueType, warnings } | { error }>}
 */
export async function createIssue({ projectKey, summary, description, priority, labels }) {
  const meta = await getCreateMeta(projectKey);
  if (meta.error) return meta;

  const warnings = [];
  const fields = {
    project: { key: projectKey },
    issuetype: { id: meta.issueType.id },
    summary,
    description,
  };

  if (meta.support.labels) fields.labels = labels;
  else warnings.push('이 프로젝트는 라벨을 지원하지 않아 라벨 없이 만들었습니다.');

  const priorities = meta.support.priorities;
  if (priority && priorities?.includes(priority)) fields.priority = { name: priority };
  else if (priority) warnings.push(`우선순위 "${priority}" 를 쓸 수 없어 기본값으로 만들었습니다.`);

  const res = await jira(route`/rest/api/3/issue`, { method: 'POST', ...jsonBody({ fields }) });
  if (!res.ok) {
    return { error: `이슈를 만들지 못했습니다 (${await errorText(res)})` };
  }
  const created = await res.json();
  const siteUrl = await getSiteUrl();
  return {
    key: created.key,
    url: issueUrl(siteUrl, created.key),
    issueType: meta.issueType.name,
    warnings,
  };
}

export async function setIssueProperty(issueKey, value, propertyKey = ANALYSIS_PROPERTY) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`, {
    method: 'PUT',
    ...jsonBody(value),
  });
  if (!res.ok) return { error: `분석 결과를 저장하지 못했습니다 (${await errorText(res)})` };
  return { ok: true };
}

/** 이슈 속성을 읽습니다. 없으면 { value: null }. */
export async function getIssueProperty(issueKey, propertyKey = ANALYSIS_PROPERTY) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`);
  if (res.status === 404) return { value: null };
  if (!res.ok) return { error: `분석 결과를 읽지 못했습니다 (${await errorText(res)})` };
  const body = await res.json();
  return { value: body.value ?? null };
}

/** JQL 문자열 값 따옴표 처리 */
const jqlValue = (value) => `"${String(value).replace(/["\\]/g, '\\$&')}"`;

/**
 * Teamwork Graph 를 못 쓸 때의 중복 후보 검색: 같은 라벨(단계·규칙)의 열린 이슈, 최근 업데이트 순.
 * @returns {Promise<{ items } | { error }>}
 */
export async function searchOpenIssuesByLabels(projectKey, labels = []) {
  const clauses = [`project = ${jqlValue(projectKey)}`, ...labels.map((l) => `labels = ${jqlValue(l)}`)];
  const jql = `${clauses.join(' AND ')} AND statusCategory != Done ORDER BY updated DESC`;
  const res = await jira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    ...jsonBody({ jql, fields: ['summary', 'status'], maxResults: DUPLICATE_SEARCH_LIMIT }),
  });
  if (!res.ok) return { error: `중복 후보를 검색하지 못했습니다 (${await errorText(res)})` };
  const body = await res.json();
  return {
    jql,
    items: (body.issues ?? []).map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      status: issue.fields?.status?.name ?? null,
      url: null,
    })),
  };
}

/** 이슈에 코멘트(ADF)를 답니다. */
export async function addComment(issueKey, body) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    ...jsonBody({ body }),
  });
  if (!res.ok) return { error: `코멘트를 달지 못했습니다 (${await errorText(res)})` };
  const created = await res.json();
  return { id: created.id };
}
