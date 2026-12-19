import api, { route } from '@forge/api';
import { adfToText } from '../core/analysis/adf';
import { STATUS_CATEGORY } from '../core/constant/cases';
import { DUPLICATE_SEARCH_LIMIT, HISTORY_SEARCH_LIMIT } from '../core/constant/gate';
import { TRACKING_LABEL } from '../core/constant/labels';
import { ANALYSIS_PROPERTY } from '../core/constant/storage';

/** Jira REST 호출. 모두 사용자 권한(asUser)으로 실행합니다. */

/** 로그를 찾을 때 살펴보는 최근 코멘트 수 */
const COMMENTS_SCANNED = 20;
/** 팀원들의 열린 담당 티켓을 읽는 페이지 크기와 상한 */
const ASSIGNED_PAGE_SIZE = 100;
const ASSIGNED_MAX_PAGES = 5;
const PREFERRED_ISSUE_TYPES = ['Bug', '버그', 'Task', '작업'];

/**
 * Jira REST 호출. 네트워크 오류는 throw 하지 않고 실패 응답(ok: false)으로 바꿔
 * 호출한 쪽이 { error } 로 돌려줄 수 있게 합니다.
 */
async function jira(path, options) {
  try {
    return await api.asUser().requestJira(path, options);
  } catch (err) {
    console.warn(`[jira] request failed: ${err.message}`);
    return {
      ok: false,
      status: 0,
      json: async () => ({ errorMessages: [`Network error (${err.message})`] }),
    };
  }
}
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
    return { error: `Could not read issue types (${await errorText(typesRes)})` };
  }
  const typesBody = await typesRes.json();
  const issueType = pickIssueType(typesBody.issueTypes ?? typesBody.values ?? []);
  if (!issueType) {
    return { error: 'This project has no issue type you can create.' };
  }

  const fieldsRes = await jira(
    route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes/${issueType.id}`,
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
export async function createIssue({
  projectKey,
  summary,
  description,
  priority,
  labels,
  assigneeId = null,
}) {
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
  else
    warnings.push('This project does not support labels, so the issue was created without labels.');

  const priorities = meta.support.priorities;
  if (priority && priorities?.includes(priority)) fields.priority = { name: priority };
  else if (priority)
    warnings.push(`Priority "${priority}" is not available, so the default was used.`);

  if (assigneeId) fields.assignee = { accountId: assigneeId };

  let res = await jira(route`/rest/api/3/issue`, { method: 'POST', ...jsonBody({ fields }) });
  if (!res.ok && fields.assignee) {
    delete fields.assignee;
    warnings.push(
      'Could not assign the ticket to the selected person, so it was created unassigned.',
    );
    res = await jira(route`/rest/api/3/issue`, { method: 'POST', ...jsonBody({ fields }) });
  }
  if (!res.ok) {
    return { error: `Could not create the issue (${await errorText(res)})` };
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
  if (!res.ok) return { error: `Could not save the data (${await errorText(res)})` };
  return { ok: true };
}

/** 이슈 속성을 읽습니다. 없으면 { value: null }. */
export async function getIssueProperty(issueKey, propertyKey = ANALYSIS_PROPERTY) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`);
  if (res.status === 404) return { value: null };
  if (!res.ok)
    return { error: `Could not read the analysis (${await errorText(res)})`, status: res.status };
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
  const clauses = [
    `project = ${jqlValue(projectKey)}`,
    ...labels.map((l) => `labels = ${jqlValue(l)}`),
  ];
  const jql = `${clauses.join(' AND ')} AND statusCategory != Done ORDER BY updated DESC`;
  const res = await jira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    ...jsonBody({ jql, fields: ['summary', 'status'], maxResults: DUPLICATE_SEARCH_LIMIT }),
  });
  if (!res.ok)
    return { error: `Could not search for duplicate candidates (${await errorText(res)})` };
  const body = await res.json();
  return {
    jql,
    items: (body.issues ?? []).map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      status: issue.fields?.status?.name ?? null,
    })),
  };
}

/**
 * 주어진 키 중 아직 완료되지 않은(statusCategory != Done) 이슈의 키 집합.
 * 상태 이름(언어·워크플로마다 다름) 대신 상태 범주로 판단하려고 씁니다.
 * @returns {Promise<{ keys: Set<string> } | { error }>}
 */
export async function filterOpenKeys(keys = []) {
  if (!keys.length) return { keys: new Set() };
  const jql = `key in (${keys.map(jqlValue).join(', ')}) AND statusCategory != Done`;
  const found = await searchJql(jql, ['status'], keys.length);
  if (found.error) return { error: `Could not check the ticket status (${found.error})` };
  return { keys: new Set(found.issues.map((issue) => issue.key)) };
}

/**
 * 이 사람들이 맡고 있는 열린 추적 티켓 (모든 프로젝트).
 * @returns {Promise<{ items, more } | { error }>} items: { summary, accountId }
 */
export async function searchOpenAssignedIssues(accountIds = []) {
  if (!accountIds.length) return { items: [], more: false };
  const jql = [
    `labels = ${jqlValue(TRACKING_LABEL)}`,
    `assignee in (${accountIds.map(jqlValue).join(', ')})`,
    'statusCategory != Done',
  ].join(' AND ');
  const found = await searchJqlPages(jql, ['summary', 'assignee'], {
    pageSize: ASSIGNED_PAGE_SIZE,
    maxPages: ASSIGNED_MAX_PAGES,
  });
  if (found.error) return { error: `Could not count the assigned tickets (${found.error})` };
  return {
    items: found.issues.map((issue) => ({
      summary: issue.fields?.summary ?? '',
      accountId: issue.fields?.assignee?.accountId ?? null,
    })),
    more: found.more,
  };
}

/** 이슈에 코멘트(ADF)를 답니다. */
export async function addComment(issueKey, body) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    ...jsonBody({ body }),
  });
  if (!res.ok) return { error: `Could not add the comment (${await errorText(res)})` };
  const created = await res.json();
  return { id: created.id };
}

/**
 * JQL 검색 (POST /search/jql). 다음 페이지 토큰으로 maxPages 까지 이어 읽습니다.
 * properties: 같이 받을 이슈 속성 키 (최대 5개). 결과의 issue.properties[키] 에 값이 옵니다.
 * @returns {Promise<{ issues, more } | { error }>} more: 상한 때문에 다 읽지 못했는지
 */
async function searchJqlPages(jql, fields, { pageSize, maxPages = 1, properties = [] }) {
  const issues = [];
  let nextPageToken = null;
  for (let page = 0; page < maxPages; page += 1) {
    const res = await jira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      ...jsonBody({
        jql,
        fields,
        maxResults: pageSize,
        ...(properties.length ? { properties } : {}),
        ...(nextPageToken ? { nextPageToken } : {}),
      }),
    });
    if (!res.ok) return { error: await errorText(res) };
    const body = await res.json();
    issues.push(...(body.issues ?? []));
    nextPageToken = body.isLast ? null : (body.nextPageToken ?? null);
    if (!nextPageToken) break;
  }
  return { issues, more: Boolean(nextPageToken) };
}

const searchJql = (jql, fields, maxResults, properties = []) =>
  searchJqlPages(jql, fields, { pageSize: maxResults, properties });

const assigneeOf = (issue) =>
  issue.fields?.assignee
    ? {
        accountId: issue.fields.assignee.accountId ?? null,
        name: issue.fields.assignee.displayName ?? '(no name)',
      }
    : null;

/** 프로젝트 id (Teamwork Graph 조회용). 못 찾으면 { error } */
export async function getProjectId(projectKey) {
  const res = await jira(route`/rest/api/3/project/${projectKey}`);
  if (!res.ok) return { error: `Could not find project ${projectKey} (${await errorText(res)})` };
  const body = await res.json();
  return { id: body.id ?? null };
}

/**
 * 해결 이력: 같은 단계 라벨의 완료된 이슈, 최근 해결 순.
 * @returns {Promise<{ jql, items } | { error }>} items: { key, summary, labels, assignee, resolvedAt }
 */
export async function searchResolvedIssuesByLabels(
  projectKey,
  labels = [],
  limit = HISTORY_SEARCH_LIMIT,
) {
  const clauses = [
    `project = ${jqlValue(projectKey)}`,
    ...labels.map((l) => `labels = ${jqlValue(l)}`),
  ];
  const jql = `${clauses.join(' AND ')} AND statusCategory = Done ORDER BY resolutiondate DESC`;
  const found = await searchJql(jql, ['summary', 'labels', 'assignee', 'resolutiondate'], limit);
  if (found.error) return { error: `Could not search the resolution history (${found.error})` };
  return {
    jql,
    items: found.issues.map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      labels: issue.fields?.labels ?? [],
      assignee: assigneeOf(issue),
      resolvedAt: issue.fields?.resolutiondate ?? null,
    })),
  };
}

/** 원인 확정 사례 검색: 페이지당 100건, 최대 3페이지 */
const CASE_PAGE_SIZE = 100;
const CASE_MAX_PAGES = 3;
/** 원인 노드 목록 상한 (이슈 패널 선택 목록) */
const CAUSE_LIST_LIMIT = 100;

/**
 * 원인이 확정된 사례: 라벨(원인 확정 표시 + 단계)이 모두 붙은 이슈와 그 원인 확정 속성.
 * @returns {Promise<{ items, more } | { error }>} items: { key, assignee, property }
 */
export async function searchCasesWithProperty(projectKey, labels, propertyKey) {
  const clauses = [
    `project = ${jqlValue(projectKey)}`,
    ...labels.map((l) => `labels = ${jqlValue(l)}`),
  ];
  const found = await searchJqlPages(
    `${clauses.join(' AND ')} ORDER BY updated DESC`,
    ['assignee', 'status', 'summary'],
    {
      pageSize: CASE_PAGE_SIZE,
      maxPages: CASE_MAX_PAGES,
      properties: [propertyKey],
    },
  );
  if (found.error) return { error: `Could not search the known causes (${found.error})` };
  return {
    more: found.more,
    items: found.issues.map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      done: issue.fields?.status?.statusCategory?.key === STATUS_CATEGORY.DONE,
      assignee: assigneeOf(issue),
      property: issue.properties?.[propertyKey] ?? null,
    })),
  };
}

/**
 * 라벨이 붙은 이슈와 그 속성 (원인 노드 목록), 최근 업데이트 순.
 * @returns {Promise<{ items } | { error }>} items: { key, summary, property }
 */
export async function searchIssuesWithProperty(projectKey, label, propertyKey) {
  const jql = `project = ${jqlValue(projectKey)} AND labels = ${jqlValue(label)} ORDER BY updated DESC`;
  const found = await searchJql(jql, ['summary'], CAUSE_LIST_LIMIT, [propertyKey]);
  if (found.error) return { error: `Could not list the known causes (${found.error})` };
  return {
    items: found.issues.map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      property: issue.properties?.[propertyKey] ?? null,
    })),
  };
}

/** 이슈에 라벨을 더합니다 (이미 있으면 그대로). */
export async function addLabel(issueKey, label) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    ...jsonBody({ update: { labels: [{ add: label }] } }),
  });
  return res.ok ? { ok: true } : { error: `Could not add the label (${await errorText(res)})` };
}

/** 이슈의 마지막 코멘트 평문. 없거나 못 읽으면 null. */
export async function getLastCommentText(issueKey) {
  const res = await jira(
    route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=1`,
  );
  if (!res.ok) {
    console.warn(`[getLastCommentText] ${issueKey}: HTTP ${res.status}`);
    return null;
  }
  const body = await res.json();
  const comment = (body.comments ?? [])[0];
  const value = comment ? adfToText(comment.body).trim() : '';
  return value || null;
}

/** 이슈가 완료(statusCategory done) 상태인지. 못 읽으면 { error }. */
export async function getIssueDone(issueKey) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}?fields=status`);
  if (!res.ok) return { error: `Could not read the issue status (${await errorText(res)})` };
  const body = await res.json();
  return { done: body.fields?.status?.statusCategory?.key === STATUS_CATEGORY.DONE };
}

/**
 * 이슈 설명과 최근 코멘트들의 평문 (코멘트는 최근 것부터).
 * @returns {Promise<{ description, comments } | { error }>}
 */
export async function getIssueTexts(issueKey) {
  const [issue, comments] = await Promise.all([
    jira(route`/rest/api/3/issue/${issueKey}?fields=description`),
    jira(
      route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=${COMMENTS_SCANNED}`,
    ),
  ]);
  if (!issue.ok) return { error: `Could not read the issue (${await errorText(issue)})` };
  const body = await issue.json();
  if (!comments.ok)
    console.warn(`[getIssueTexts] comments of ${issueKey} not read (HTTP ${comments.status})`);
  const list = comments.ok ? ((await comments.json()).comments ?? []) : [];
  return {
    description: adfToText(body.fields?.description).trim(),
    comments: list.map((c) => adfToText(c.body).trim()).filter(Boolean),
  };
}

/** 라벨 중 하나라도 붙은 이슈들의 키·라벨·완료 여부·프로젝트 (데모 티켓 찾기용). */
export async function searchIssuesByLabels(
  projectKey,
  labels,
  { pageSize = 100, maxPages = 5 } = {},
) {
  const jql = `project = ${jqlValue(projectKey)} AND labels in (${labels.map(jqlValue).join(', ')})`;
  const found = await searchJqlPages(jql, ['labels', 'status', 'project'], { pageSize, maxPages });
  if (found.error) return { error: `Could not find the demo tickets (${found.error})` };
  return {
    more: found.more,
    items: found.issues.map((issue) => ({
      key: issue.key,
      projectKey: issue.fields?.project?.key ?? null,
      labels: issue.fields?.labels ?? [],
      done: issue.fields?.status?.statusCategory?.key === STATUS_CATEGORY.DONE,
    })),
  };
}

/**
 * 이슈를 지웁니다. 이슈 속성도 함께 사라집니다. 사용자의 "이슈 삭제" 권한이 필요합니다.
 * @returns {{ ok: true } | { error, status }} status 로 권한 없음(403)·이미 없음(404)을 구분합니다.
 */
export async function deleteIssue(issueKey) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' });
  return res.ok ? { ok: true } : { error: await errorText(res), status: res.status };
}

/** 필드를 그대로 받아 이슈를 만듭니다. @returns {{ key } | { error }} */
export async function createIssueRaw(fields) {
  const res = await jira(route`/rest/api/3/issue`, { method: 'POST', ...jsonBody({ fields }) });
  if (!res.ok) return { error: await errorText(res) };
  return { key: (await res.json()).key };
}

/** 완료(statusCategory done)로 가는 전환 id. 없으면 null. */
export async function findDoneTransition(issueKey) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/transitions`);
  if (!res.ok) {
    console.warn(`[findDoneTransition] ${issueKey}: HTTP ${res.status}`);
    return null;
  }
  const body = await res.json();
  return (
    (body.transitions ?? []).find((t) => t.to?.statusCategory?.key === STATUS_CATEGORY.DONE)?.id ??
    null
  );
}

export async function transitionIssue(issueKey, transitionId) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    ...jsonBody({ transition: { id: transitionId } }),
  });
  return res.ok ? { ok: true } : { error: await errorText(res) };
}

/** "Relates" 링크 유형 (없으면 첫 번째). 못 읽으면 null. */
export async function findRelatesLinkType() {
  const res = await jira(route`/rest/api/3/issueLinkType`);
  if (!res.ok) {
    console.warn(`[findRelatesLinkType] HTTP ${res.status}`);
    return null;
  }
  const types = (await res.json()).issueLinkTypes ?? [];
  return types.find((t) => /relate|관련/i.test(t.name ?? '')) ?? types[0] ?? null;
}

export async function linkIssues(typeName, inwardKey, outwardKey) {
  const res = await jira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    ...jsonBody({
      type: { name: typeName },
      inwardIssue: { key: inwardKey },
      outwardIssue: { key: outwardKey },
    }),
  });
  return res.ok ? { ok: true } : { error: await errorText(res) };
}
