import api, { route } from '@forge/api';

/** Jira REST calls. All run with the user's permissions (asUser). */

export const ANALYSIS_PROPERTY = 'hdmi-analysis';
/** Decision record (decisions, judgement provider, verdicts). Appended to on the same issue. */
export const VERDICT_PROPERTY = 'hdmi-verdict';
export const DUPLICATE_SEARCH_LIMIT = 25;
/** Includes localized names, because Jira returns issue type names in the site language (e.g. Korean sites). */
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
    // Not a JSON body: use the status code only.
  }
  return `HTTP ${response.status}`;
}

/** Picks an issue type the project can create: Bug → Task → the first one (sub-tasks excluded). */
export function pickIssueType(issueTypes = []) {
  const candidates = issueTypes.filter((t) => !t.subtask);
  for (const name of PREFERRED_ISSUE_TYPES) {
    const found = candidates.find((t) => t.name?.toLowerCase() === name.toLowerCase());
    if (found) return found;
  }
  return candidates[0] ?? null;
}

/** Reads priority and labels support, and the priority values, from an issue type's field list. */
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
 * Builds a /browse link from the site address (https://site.atlassian.net).
 * The self field of REST responses inside Forge points at api.atlassian.com, so it is not used.
 */
export function issueUrl(baseUrl, key) {
  const match = String(baseUrl ?? '').match(/^(https?:\/\/[^/]+)/);
  return match ? `${match[1]}/browse/${key}` : `/browse/${key}`;
}

/** Site address. null if it cannot be read (relative links are used then). */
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
 * Creates an issue. If the project does not support priority or labels, those fields are left out with a warning.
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
  else warnings.push('This project does not support labels, so the issue was created without labels.');

  const priorities = meta.support.priorities;
  if (priority && priorities?.includes(priority)) fields.priority = { name: priority };
  else if (priority) warnings.push(`Priority "${priority}" is not available, so the default was used.`);

  const res = await jira(route`/rest/api/3/issue`, { method: 'POST', ...jsonBody({ fields }) });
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
  if (!res.ok) return { error: `Could not save the analysis (${await errorText(res)})` };
  return { ok: true };
}

/** Reads an issue property. { value: null } when it does not exist. */
export async function getIssueProperty(issueKey, propertyKey = ANALYSIS_PROPERTY) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`);
  if (res.status === 404) return { value: null };
  if (!res.ok) return { error: `Could not read the analysis (${await errorText(res)})` };
  const body = await res.json();
  return { value: body.value ?? null };
}

/** Quotes a JQL string value */
const jqlValue = (value) => `"${String(value).replace(/["\\]/g, '\\$&')}"`;

/**
 * Duplicate search when Teamwork Graph is unavailable: open issues with the same labels (stage, rule), most recently updated first.
 * @returns {Promise<{ items } | { error }>}
 */
export async function searchOpenIssuesByLabels(projectKey, labels = []) {
  const clauses = [`project = ${jqlValue(projectKey)}`, ...labels.map((l) => `labels = ${jqlValue(l)}`)];
  const jql = `${clauses.join(' AND ')} AND statusCategory != Done ORDER BY updated DESC`;
  const res = await jira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    ...jsonBody({ jql, fields: ['summary', 'status'], maxResults: DUPLICATE_SEARCH_LIMIT }),
  });
  if (!res.ok) return { error: `Could not search for duplicate candidates (${await errorText(res)})` };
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

/** Adds a comment (ADF) to an issue. */
export async function addComment(issueKey, body) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    ...jsonBody({ body }),
  });
  if (!res.ok) return { error: `Could not add the comment (${await errorText(res)})` };
  const created = await res.json();
  return { id: created.id };
}

/** JQL search (POST /search/jql). */
async function searchJql(jql, fields, maxResults) {
  const res = await jira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    ...jsonBody({ jql, fields, maxResults }),
  });
  if (!res.ok) return { error: await errorText(res) };
  const body = await res.json();
  return { issues: body.issues ?? [] };
}

export const HISTORY_SEARCH_LIMIT = 10;

/**
 * Resolution history: done issues with the same stage label, most recently resolved first.
 * @returns {Promise<{ jql, items } | { error }>} items: { key, summary, labels, assignee, resolvedAt }
 */
export async function searchResolvedIssuesByLabels(projectKey, labels = [], limit = HISTORY_SEARCH_LIMIT) {
  const clauses = [`project = ${jqlValue(projectKey)}`, ...labels.map((l) => `labels = ${jqlValue(l)}`)];
  const jql = `${clauses.join(' AND ')} AND statusCategory = Done ORDER BY resolutiondate DESC`;
  const found = await searchJql(jql, ['summary', 'labels', 'assignee', 'resolutiondate'], limit);
  if (found.error) return { error: `Could not search the resolution history (${found.error})` };
  return {
    jql,
    items: found.issues.map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      labels: issue.fields?.labels ?? [],
      assignee: issue.fields?.assignee
        ? { accountId: issue.fields.assignee.accountId ?? null, name: issue.fields.assignee.displayName ?? '(no name)' }
        : null,
      resolvedAt: issue.fields?.resolutiondate ?? null,
    })),
  };
}

/** ADF to plain text (paragraphs become line breaks). */
export function adfToText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  const inner = (node.content ?? []).map(adfToText).join('');
  return ['paragraph', 'heading', 'listItem', 'codeBlock'].includes(node.type) ? `${inner}\n` : inner;
}

/** Plain text of the issue's last comment. null if there is none or it cannot be read. */
export async function getLastCommentText(issueKey) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=1`);
  if (!res.ok) return null;
  const body = await res.json();
  const comment = (body.comments ?? [])[0];
  const value = comment ? adfToText(comment.body).trim() : '';
  return value || null;
}

/** Keys, labels and done state of issues with a label (prevents duplicate demo history and retries the done transition). */
export async function searchIssuesByLabel(projectKey, label, limit = 50) {
  const jql = `project = ${jqlValue(projectKey)} AND labels = ${jqlValue(label)}`;
  const found = await searchJql(jql, ['labels', 'status'], limit);
  if (found.error) return { error: `Could not check the existing demo history (${found.error})` };
  return {
    items: found.issues.map((issue) => ({
      key: issue.key,
      labels: issue.fields?.labels ?? [],
      done: issue.fields?.status?.statusCategory?.key === 'done',
    })),
  };
}

/** Creates an issue from raw fields. @returns {{ key } | { error }} */
export async function createIssueRaw(fields) {
  const res = await jira(route`/rest/api/3/issue`, { method: 'POST', ...jsonBody({ fields }) });
  if (!res.ok) return { error: await errorText(res) };
  return { key: (await res.json()).key };
}

/** Id of a transition into done (statusCategory done). null if there is none. */
export async function findDoneTransition(issueKey) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/transitions`);
  if (!res.ok) return null;
  const body = await res.json();
  return (body.transitions ?? []).find((t) => t.to?.statusCategory?.key === 'done')?.id ?? null;
}

export async function transitionIssue(issueKey, transitionId) {
  const res = await jira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    ...jsonBody({ transition: { id: transitionId } }),
  });
  return res.ok ? { ok: true } : { error: await errorText(res) };
}

/** The "Relates" link type (or the first one). null if it cannot be read. Includes the localized name used on Korean sites. */
export async function findRelatesLinkType() {
  const res = await jira(route`/rest/api/3/issueLinkType`);
  if (!res.ok) return null;
  const types = (await res.json()).issueLinkTypes ?? [];
  return types.find((t) => /relate|관련/i.test(t.name ?? '')) ?? types[0] ?? null;
}

export async function linkIssues(typeName, inwardKey, outwardKey) {
  const res = await jira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    ...jsonBody({ type: { name: typeName }, inwardIssue: { key: inwardKey }, outwardIssue: { key: outwardKey } }),
  });
  return res.ok ? { ok: true } : { error: await errorText(res) };
}
