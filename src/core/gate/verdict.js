import { DECISION_KEYS } from './recommend';
import { DECISION } from '../constant/gate';

/**
 * 판정 기록(이슈 속성 hdmi-verdict) 다루기. 순수 함수입니다.
 * { version, records: [판정], outcomes: [재현 결과] } 를 이슈마다 하나 둡니다.
 * 이슈 속성 값 한도(32KB) 안에 들도록 각 목록은 최근 MAX_ENTRIES 건만 남깁니다.
 */

export const MAX_ENTRIES = 50;

const emptyVerdict = () => ({ version: 1, records: [], outcomes: [] });

const pick = (value, allowed, fallback = null) => (allowed.includes(value) ? value : fallback);

/**
 * 화면이 보낸 판정 정보를 기록용으로 정리합니다. 화면 값은 믿지 않고 형식만 남깁니다.
 * (규칙 추천은 서버가 다시 계산한 값을 씁니다.)
 */
export function sanitizeGateInput(gate = {}) {
  return {
    recommended: pick(gate.recommended, DECISION_KEYS),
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

/**
 * 이 이슈에 근거가 몇 번 쌓였는지 (새 티켓 1 + 근거 추가 횟수).
 * 데모 이력이나 수동 생성처럼 'new' 기록이 없는 기존 티켓에 근거('add')가 달렸다면 원래 티켓 1건을 더해 셉니다.
 */
export function reproCount(value) {
  const records = normalize(value).records;
  const news = records.filter((r) => r.decision === DECISION.NEW).length;
  const adds = records.filter((r) => r.decision === DECISION.ADD).length;
  return news === 0 && adds > 0 ? Math.min(MAX_ENTRIES, adds + 1) : news + adds;
}

/** 기존 티켓에 근거를 한 건 더할 때의 다음 근거 번호 (판정 기록이 없던 티켓도 최소 2회째부터 시작) */
export const nextEvidenceCount = (value) =>
  Math.min(MAX_ENTRIES, Math.max(1, reproCount(value)) + 1);
