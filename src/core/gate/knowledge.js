import { CUSTOMER_MAX_CHARS } from '../constant/hardware';
import {
  CAUSE_CATEGORY_KEYS,
  CAUSE_CATEGORY_LABELS,
  CAUSE_SUMMARY_TAG,
  CONTEXT_MATCH_LABELS,
  NEW_CAUSE_OPTION,
} from '../constant/knowledge';

/**
 * 지식 그래프 (순수 함수). 사례 티켓의 원인 확정(hdmi-resolution)을 만들고,
 * 같은 단계의 원인 확정 사례를 원인 노드별로 묶어 판정 게이트의 "알려진 원인" 을 만듭니다.
 * 사례 수·회사·모델 같은 집계는 저장하지 않고 여기서 읽을 때 계산합니다.
 */

export const RESOLUTION_VERSION = 1;
export const CAUSE_VERSION = 1;
export const KNOWN_CAUSES_SHOWN = 3;
const CAUSE_TITLE_MAX = 120;
const COUNTERMEASURE_MAX = 500;
const CONTEXT_VALUE_MAX = 80;
const CASE_KEYS_SHOWN = 3;
const IMPACT_CASES_SHOWN = 10;
const FIXED_BY_SHOWN = 2;
/** 회귀 감지: 같은 싱크 펌웨어 사례가 이 수 이상이고, 원인의 사례 중 이 비율 이상일 때 */
const FIRMWARE_MIN_CASES = 2;
const FIRMWARE_MIN_SHARE = 2 / 3;

const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** 로그 머리줄에서 기기 정보만 (모델·펌웨어·케이블·회사). 없으면 null. */
export function contextOf(header = {}) {
  const pick = (key, max = CONTEXT_VALUE_MAX) => clean(header?.[key], max) || null;
  return {
    source: pick('source'),
    sourceFw: pick('source_fw'),
    sink: pick('sink'),
    sinkFw: pick('sink_fw'),
    cable: pick('cable'),
    customer: pick('customer', CUSTOMER_MAX_CHARS),
  };
}

export const causeSummary = (title) => `${CAUSE_SUMMARY_TAG} ${title}`;
export const causeCategoryLabel = (key) =>
  CAUSE_CATEGORY_LABELS[key] ?? CAUSE_CATEGORY_LABELS.unknown;

/** 원인 노드 요약에서 제목만 */
export const causeTitleOf = (summary) =>
  String(summary ?? '')
    .replace(CAUSE_SUMMARY_TAG, '')
    .trim();

/**
 * 이슈 패널이 보낸 원인 확정 입력을 정리합니다. 원인 노드 키의 형식·프로젝트 확인은 flows 가 합니다.
 * @returns {{ causeKey?, newCause?: { title, category }, countermeasure, verified } | { error }}
 */
export function sanitizeRootCauseInput(input = {}) {
  const countermeasure = clean(input.countermeasure, COUNTERMEASURE_MAX);
  if (!countermeasure) return { error: 'Describe the fix that was applied.' };
  const verified = input.verified === true;
  const causeKey = clean(input.causeKey, 40).toUpperCase();
  if (causeKey) return { causeKey, countermeasure, verified };
  const title = clean(input.newCause?.title, CAUSE_TITLE_MAX);
  if (!title) return { error: 'Pick a known cause or give the new cause a short title.' };
  const category = input.newCause?.category;
  if (!CAUSE_CATEGORY_KEYS.includes(category)) return { error: 'Pick a cause category.' };
  return { newCause: { title, category }, countermeasure, verified };
}

/**
 * 이슈 패널 RootCause 폼의 초기 상태와 원인 목록을 불러온 뒤의 선택값을 계산합니다.
 * 이미 원인이 확정된 티켓이면 기존 대책·검증 여부를 채우고, 기록된 원인 티켓이 목록에 없으면
 * 첫 번째 알려진 원인(목록이 비어 있으면 새 원인 만들기 + 이전 제목·분류)으로 옮깁니다.
 */
export function initialRootCauseDraft(resolution = null, causes = null) {
  const fix = resolution?.countermeasure ?? '';
  const verified = Boolean(resolution?.verified);
  if (!Array.isArray(causes)) {
    return {
      choice: resolution?.causeKey ?? null,
      title: '',
      category: null,
      fix,
      verified,
    };
  }
  if (resolution?.causeKey && causes.some((c) => c.key === resolution.causeKey)) {
    return { choice: resolution.causeKey, title: '', category: null, fix, verified };
  }
  if (causes.length > 0) {
    return { choice: causes[0].key, title: '', category: null, fix, verified };
  }
  return {
    choice: NEW_CAUSE_OPTION,
    title: resolution?.causeTitle ?? '',
    category:
      resolution?.category && CAUSE_CATEGORY_KEYS.includes(resolution.category)
        ? resolution.category
        : null,
    fix,
    verified,
  };
}

export const buildCauseProperty = ({ title, category }) => ({
  version: CAUSE_VERSION,
  title,
  category,
});

/** 원인 노드 속성 읽기 (형식이 맞지 않으면 null) */
export function readCause(value) {
  if (!value || typeof value !== 'object' || !value.title) return null;
  return {
    title: String(value.title),
    category: CAUSE_CATEGORY_KEYS.includes(value.category) ? value.category : 'unknown',
  };
}

/**
 * 사례 티켓의 원인 확정 기록. 단계·규칙·기기 정보는 이슈에 저장된 분석 결과에서 읽습니다.
 * @param cause { key, title, category } 원인 노드
 * @param stored 사례 이슈의 hdmi-analysis 값
 */
export function buildResolution({
  cause,
  countermeasure,
  verified,
  stored,
  accountId = null,
  at = new Date().toISOString(),
}) {
  const hits = stored?.hits ?? [];
  return {
    version: RESOLUTION_VERSION,
    causeKey: cause.key,
    causeTitle: cause.title,
    category: cause.category,
    countermeasure,
    verified: Boolean(verified),
    stage: hits[0]?.stage ?? null,
    rules: hits.map((h) => h.id),
    context: contextOf(stored?.header),
    at,
    actor: accountId,
  };
}

/** 원인 확정 기록 읽기 (형식이 맞지 않으면 null). 저장된 version 1 을 받습니다. */
export function readResolution(value) {
  if (!value || typeof value !== 'object' || !value.causeKey) return null;
  return {
    causeKey: String(value.causeKey),
    causeTitle: String(value.causeTitle ?? value.causeKey),
    category: CAUSE_CATEGORY_KEYS.includes(value.category) ? value.category : 'unknown',
    countermeasure: String(value.countermeasure ?? ''),
    verified: value.verified === true,
    stage: value.stage ?? null,
    rules: Array.isArray(value.rules) ? value.rules : [],
    context: { ...contextOf({}), ...(value.context ?? {}) },
    at: value.at ?? null,
  };
}

const text = (value, marks) => ({ type: 'text', text: String(value), ...(marks ? { marks } : {}) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const doc = (content) => ({ type: 'doc', version: 1, content });

/** 원인 노드 설명(ADF) */
export function buildCauseDescription({ title, category, countermeasure }) {
  return doc([
    paragraph(
      text('Known cause recorded by HDMI Log Analyzer. ', [{ type: 'em' }]),
      text('Tickets with this root cause are linked to this one.', [{ type: 'em' }]),
    ),
    paragraph(text('Cause: ', [{ type: 'strong' }]), text(title)),
    paragraph(text('Category: ', [{ type: 'strong' }]), text(causeCategoryLabel(category))),
    paragraph(text('First fix: ', [{ type: 'strong' }]), text(countermeasure)),
  ]);
}

/** 사례 티켓에 다는 원인 확정 코멘트(ADF) */
export function buildRootCauseComment(resolution) {
  return doc([
    paragraph(
      text('Root cause: ', [{ type: 'strong' }]),
      text(`${resolution.causeTitle} (${causeCategoryLabel(resolution.category)}, `),
      text(resolution.causeKey),
      text(')'),
    ),
    paragraph(text('Fix: ', [{ type: 'strong' }]), text(resolution.countermeasure)),
    paragraph(
      text(
        resolution.verified
          ? 'Fix verified: the symptom no longer reproduces.'
          : 'Fix not verified yet.',
      ),
    ),
  ]);
}

const unique = (values) => [...new Set(values.filter(Boolean))];
const latestFirst = (a, b) => String(b.at ?? '').localeCompare(String(a.at ?? ''));

/** 두 기기 정보가 이 항목에서 같은지. 펌웨어는 같은 싱크 모델일 때만 비교합니다. */
function sameContext(a, b, key) {
  if (!a?.[key] || !b?.[key]) return false;
  const equal = (k) => a[k].toLowerCase() === b[k]?.toLowerCase();
  return key === 'sinkFw' ? Boolean(a.sink && b.sink) && equal('sink') && equal(key) : equal(key);
}

/** 한 원인의 사례 중 같은 싱크 펌웨어가 몰려 있으면 { value, count, of, sinks } */
function firmwareSignal(cases) {
  const byFw = new Map();
  for (const c of cases) {
    const fw = c.resolution.context.sinkFw;
    if (fw) byFw.set(fw, [...(byFw.get(fw) ?? []), c]);
  }
  const [value, group] = [...byFw.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  if (!group || group.length < FIRMWARE_MIN_CASES) return null;
  if (group.length / cases.length < FIRMWARE_MIN_SHARE) return null;
  return {
    value,
    count: group.length,
    of: cases.length,
    sinks: unique(group.map((c) => c.resolution.context.sink)),
  };
}

/** 고친 사람(사례 담당자)별 건수, 팀 정보(Teamwork Graph)에 있으면 지금 맡은 HDMI 티켓 수 */
function fixedBy(cases, teams) {
  const loadOf = new Map(
    teams.flatMap((t) => (t.members ?? []).map((m) => [m.accountId, m.hdmiLoad])),
  );
  const byId = new Map();
  for (const c of cases) {
    const id = c.assignee?.accountId;
    if (!id) continue;
    const entry = byId.get(id) ?? {
      accountId: id,
      name: c.assignee.name,
      count: 0,
      hdmiLoad: typeof loadOf.get(id) === 'number' ? loadOf.get(id) : null,
    };
    entry.count += 1;
    byId.set(id, entry);
  }
  return [...byId.values()].sort((a, b) => b.count - a.count).slice(0, FIXED_BY_SHOWN);
}

/**
 * 같은 단계의 원인 확정 사례를 원인 노드별로 묶고 지금 로그와 가까운 순으로 정렬합니다.
 * @param cases [{ key, url?, assignee, resolution }] resolution 은 readResolution 결과
 * @param options.analysis 지금 로그의 분석 결과 (규칙 비교)
 * @param options.header 지금 로그의 머리줄 (기기 정보 비교)
 * @param options.teams Teamwork Graph 팀 (고친 사람의 지금 담당 수)
 * @returns {{ items, causes: number, cases: number }}
 */
export function summarizeKnownCauses(cases = [], { analysis, header = {}, teams = [] } = {}) {
  const current = contextOf(header);
  const primaryRule = analysis?.hits?.[0]?.id ?? null;
  const groups = new Map();
  for (const c of cases) {
    if (!c?.resolution) continue;
    groups.set(c.resolution.causeKey, [...(groups.get(c.resolution.causeKey) ?? []), c]);
  }

  const items = [...groups.entries()].map(([causeKey, group]) => {
    const sorted = [...group].sort((a, b) => latestFirst(a.resolution, b.resolution));
    const latest = sorted[0].resolution;
    const verifiedCases = sorted.filter((c) => c.resolution.verified);
    const firmware = firmwareSignal(sorted);
    const matches = Object.keys(CONTEXT_MATCH_LABELS).filter((key) =>
      sorted.some((c) => sameContext(current, c.resolution.context, key)),
    );
    return {
      causeKey,
      causeUrl: sorted[0].causeUrl ?? null,
      title: latest.causeTitle,
      category: latest.category,
      categoryLabel: causeCategoryLabel(latest.category),
      cases: sorted.length,
      verified: verifiedCases.length,
      sameRule: Boolean(
        primaryRule && sorted.some((c) => c.resolution.rules.includes(primaryRule)),
      ),
      countermeasure: (verifiedCases[0] ?? sorted[0]).resolution.countermeasure,
      customers: unique(sorted.map((c) => c.resolution.context.customer)),
      models: unique(sorted.map((c) => c.resolution.context.sink)),
      firmware,
      // 선제 경고: 지금 기기가 사례가 몰린 그 모델·펌웨어 그대로인지 (펌웨어 번호는 모델마다 다르므로 모델도 같아야 함)
      sameFirmware: Boolean(
        firmware &&
        current.sinkFw &&
        current.sink &&
        current.sinkFw.toLowerCase() === String(firmware.value).toLowerCase() &&
        firmware.sinks.some((s) => s.toLowerCase() === current.sink.toLowerCase()),
      ),
      matches: matches.map((key) => CONTEXT_MATCH_LABELS[key]),
      fixedBy: fixedBy(sorted, teams),
      caseLinks: sorted.slice(0, CASE_KEYS_SHOWN).map((c) => ({ key: c.key, url: c.url ?? null })),
    };
  });

  items.sort(
    (a, b) =>
      b.matches.length - a.matches.length ||
      Number(b.sameRule) - Number(a.sameRule) ||
      b.verified - a.verified ||
      b.cases - a.cases,
  );
  return {
    items: items.slice(0, KNOWN_CAUSES_SHOWN),
    causes: items.length,
    cases: cases.filter((c) => c?.resolution).length,
  };
}

/**
 * 원인 티켓(hdmi-known-cause)의 이슈 패널용 영향 범위 요약.
 * 이 원인에 연결된 사례들의 미해결/해결 수, 검증된 수정 수, 영향 모델·펌웨어·고객사, 사례 링크를 집계합니다.
 */
export function summarizeCauseImpact(causeKey, cases = []) {
  const matched = cases
    .filter((c) => c?.resolution?.causeKey === causeKey)
    .sort((a, b) => latestFirst(a.resolution, b.resolution));
  const verifiedCases = matched.filter((c) => c.resolution.verified);
  const resolved = matched.filter((c) => c.done === true).length;
  const open = matched.length - resolved;
  return {
    total: matched.length,
    open,
    resolved,
    verified: verifiedCases.length,
    latestFix: (verifiedCases[0] ?? matched[0])?.resolution.countermeasure ?? null,
    models: unique(matched.map((c) => c.resolution.context.sink)),
    firmwares: unique(matched.map((c) => c.resolution.context.sinkFw)),
    customers: unique(matched.map((c) => c.resolution.context.customer)),
    firmware: firmwareSignal(matched),
    cases: matched.slice(0, IMPACT_CASES_SHOWN).map((c) => ({
      key: c.key,
      url: c.url ?? null,
      summary: c.summary ?? '',
      done: Boolean(c.done),
      verified: Boolean(c.resolution.verified),
      sink: c.resolution.context.sink ?? null,
      customer: c.resolution.context.customer ?? null,
    })),
  };
}
