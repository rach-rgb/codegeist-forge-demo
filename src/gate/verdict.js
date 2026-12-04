import { DECISION_KEYS } from './recommend';

/**
 * Decision records (issue property hdmi-verdict). Pure functions.
 * Each issue holds one { version, records: [decisions], outcomes: [reproduction outcomes] }.
 * To stay within the issue property size limit (32KB), each list keeps only the latest MAX_ENTRIES entries.
 */

export const OUTCOMES = {
  confirmed: 'Confirmed (reproduced, cause is right)',
  rejected: 'Rejected (not the cause)',
  'needs-more-data': 'Needs more data',
};
export const MAX_ENTRIES = 50;

export const emptyVerdict = () => ({ version: 1, records: [], outcomes: [] });

const pick = (value, allowed, fallback = null) => (allowed.includes(value) ? value : fallback);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);

/**
 * Cleans the gate info sent by the UI for the record. UI values are not trusted; only their shape is kept.
 * (The rule recommendation uses the value recomputed on the server.)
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

export function buildRecord({ decision, gate, ruleDecision, analysis, accountId, at = new Date().toISOString() }) {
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

/** How many times evidence was recorded on this issue (1 for the new ticket + each added evidence) */
export const reproCount = (value) => normalize(value).records.filter((r) => r.decision === 'new' || r.decision === 'add').length;
