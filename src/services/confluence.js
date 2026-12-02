import api, { route } from '@forge/api';

const MAX_TERMS = 8;

/**
 * 자유 텍스트를 CQL 검색어로 바꿉니다.
 * CQL 예약 문자와 따옴표를 지우고, 너무 긴 문장은 앞쪽 단어만 씁니다.
 */
export function buildCql(text) {
  const terms = String(text ?? '')
    .replace(/["\\(){}[\]~*?!^:+\-&|]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_TERMS);

  if (terms.length === 0) {
    return null;
  }
  return `type = page AND text ~ "${terms.join(' ')}" ORDER BY lastmodified DESC`;
}

/** Confluence 검색 응답을 UI·Rovo 에 필요한 형태로 변환합니다. */
export function toPages(body = {}) {
  const base = body._links?.base ?? '';
  return (body.results ?? []).map((result) => ({
    id: result.content?.id ?? null,
    title: result.content?.title ?? result.title ?? '(제목 없음)',
    space: result.resultGlobalContainer?.title ?? null,
    excerpt: stripHighlight(result.excerpt),
    url: result.url ? `${base}${result.url}` : null,
    lastModified: result.lastModified ?? null,
  }));
}

function stripHighlight(excerpt) {
  return String(excerpt ?? '')
    .replace(/@@@(end)?hl@@@/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 사용자 권한으로 Confluence 페이지를 검색합니다 (scope: search:confluence).
 * 앱이 같은 사이트의 Confluence 에도 설치되어 있어야 합니다.
 */
export async function searchPages(text, limit = 5) {
  const cql = buildCql(text);
  if (!cql) {
    return { pages: [] };
  }
  return runCql(cql, limit);
}

export const RECENT_PAGES_CQL = 'type = page ORDER BY lastmodified DESC';

/**
 * 관련 페이지를 찾고, 결과가 없으면 최근 수정된 페이지를 대신 돌려줍니다 (fallback: true).
 * 데모에서 "검색은 되지만 맞는 페이지가 없음"과 "Confluence 를 못 읽음"을 구분할 수 있습니다.
 */
export async function searchPagesWithFallback(text, limit = 5) {
  const result = await searchPages(text, limit);
  if (result.error || result.pages.length > 0) {
    return { ...result, fallback: false };
  }
  const recent = await runCql(RECENT_PAGES_CQL, limit);
  return { ...recent, fallback: true };
}

async function runCql(cql, limit) {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${limit}`);

  if (!response.ok) {
    return { error: `Confluence API 오류 (${response.status})`, pages: [] };
  }

  return { pages: toPages(await response.json()) };
}
