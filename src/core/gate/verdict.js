import { DECISION_KEYS } from './recommend';

/**
 * 판정 기록(이슈 속성 hdmi-verdict) 다루기. 순수 함수입니다.
 * { version, records: [판정], outcomes: [재현 결과] } 를 이슈마다 하나 둡니다.
 * 이슈 속성 값 한도(32KB) 안에 들도록 각 목록은 최근 MAX_ENTRIES 건만 남깁니다.
 */

/** 재현 결과 키 → 이름 */
export const OUTCOME_LABELS = {
  confirmed: 'Confirmed (reproduced, cause is right)',
  rejected: 'Rejected (not the cause)',
  'needs-more-data': 'Needs more data',
};
export const OUTCOME_KEYS = Object.keys(OUTCOME_LABELS);
export const MAX_ENTRIES = 50;

export const emptyVerdict = () => ({ version: 1, records: [], outcomes: [] });

const pick = (value, allowed, fallback = null) => (allowed.includes(value) ? value : fallback);
const num = (v) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;

/**
 * 화면이 보낸 판정 정보를 기록용으로 정리합니다. 화면 값은 믿지 않고 형식만 남깁니다.
 * (규칙 추천은 서버가 다시 계산한 값을 씁니다.)
 */
export function sanitizeGateInput(gate = {}) {
  const answers = {};
  for (const [name, a] of Object.entries(gate.jevAnswers ?? {}).slice(0, 10)) {
    if (!a || typeof a !== 'object') continue;
    answers[String(name).slice(0, 40)] = {
      value: typeof a.value === 'boolean' ? a.value : String(a.value ?? '').slice(0, 80),
      confidence: num(a.confidence),
    };
  }
  return {
    recommended: pick(gate.recommended, DECISION_KEYS),
    provider: pick(gate.provider, ['none', 'jev'], 'none'),
    jevModel: gate.jevModel ? String(gate.jevModel).slice(0, 40) : null,
    jevAnswers: Object.keys(answers).length ? answers : null,
    teamName: gate.teamName ? String(gate.teamName).slice(0, 120) : null,
  };
}

/**
 * 판정 게이트 결과(runGate 의 gate)에서 판정 기록에 남길 정보만 고릅니다.
 * 프로젝트 페이지와 Rovo action 이 같은 모양으로 기록하게 합니다.
 */
export function gateRecordOf(gate) {
  if (!gate) return undefined;
  const team = (gate.teams ?? []).find((x) => x.id === gate.recommendation?.teamId);
  return {
    recommended: gate.recommendation?.decision,
    provider: gate.judge?.provider === 'jev' && gate.judge?.status === 'ok' ? 'jev' : 'none',
    jevModel: gate.judge?.model ?? null,
    jevAnswers: gate.judge?.answers ?? null,
    teamName: team?.name ?? null,
  };
}

export function buildRecord({
  decision,
  gate,
  ruleDecision,
  analysis,
  accountId,
  at = new Date().toISOString(),
}) {
  const clean = sanitizeGateInput(gate);
  return {
    at,
    decision,
    ruleRecommended: ruleDecision,
    recommended: clean.recommended ?? ruleDecision,
    followedRecommendation: decision === (clean.recommended ?? ruleDecision),
    provider: clean.provider,
    jevModel: clean.jevModel,
    jevAnswers: clean.jevAnswers,
    team: clean.teamName,
    rules: analysis.hits.map((h) => h.id),
    actor: accountId ?? null,
  };
}

const normalize = (value) => ({
  ...emptyVerdict(),
  ...(value && typeof value === 'object' ? value : {}),
  records: Array.isArray(value?.records) ? value.records : [],
  outcomes: Array.isArray(value?.outcomes) ? value.outcomes : [],
});

export function appendRecord(value, record) {
  const v = normalize(value);
  return { ...v, records: [...v.records, record].slice(-MAX_ENTRIES) };
}

export function appendOutcome(value, outcome) {
  const v = normalize(value);
  return { ...v, outcomes: [...v.outcomes, outcome].slice(-MAX_ENTRIES) };
}

/** 이 이슈에 근거가 몇 번 쌓였는지 (새 티켓 1 + 근거 추가 횟수) */
export const reproCount = (value) =>
  normalize(value).records.filter((r) => r.decision === 'new' || r.decision === 'add').length;

/**
 * 진행 트래커용 요약: 근거 횟수, 담당 팀, 마지막 결정, 마지막 재현 결과.
 * 기록이 없으면(이 앱 밖에서 만든 이슈) 모두 비어 있습니다.
 */
export function verdictSummary(value) {
  const v = normalize(value);
  const lastRecord = v.records.at(-1) ?? null;
  const lastTeam = [...v.records].reverse().find((r) => r.team)?.team ?? null;
  const lastOutcome = v.outcomes.at(-1) ?? null;
  return {
    reproCount: reproCount(value),
    team: lastTeam,
    lastDecision: lastRecord ? { decision: lastRecord.decision, at: lastRecord.at } : null,
    lastOutcome: lastOutcome
      ? {
          outcome: lastOutcome.outcome,
          label: OUTCOME_LABELS[lastOutcome.outcome] ?? lastOutcome.outcome,
          at: lastOutcome.at,
        }
      : null,
  };
}
