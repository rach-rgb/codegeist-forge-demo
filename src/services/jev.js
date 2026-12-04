import { fetch } from '@forge/api';
import { PRIORITY_ORDER } from '../analysis/rules';

/**
 * Client for Jev (TypeSafe AI's judgement-only model). **Off by default.**
 *
 * To turn it on (both are needed):
 *   1. Uncomment api.typesafe.ai under permissions.external.fetch.backend in manifest.yml
 *      (adding egress → major version upgrade and re-consent, and the app loses Runs on Atlassian eligibility)
 *   2. forge variables set --encrypt TYPESAFE_API_KEY <key>
 *
 * Request: POST /v1/systemone { model, state, questions } → { answers: { <question name>: {...} } }
 * Question types: noul (yes/no probability), choice (one option + confidence), score (ordered levels).
 * Response field names follow the public docs example (noul); choice/score are read accepting several shapes.
 */

export const JEV_URL = 'https://api.typesafe.ai/v1/systemone';
export const DEFAULT_MODEL = 'jev-latest';
export const DEFAULT_TIMEOUT_MS = 3000;
const SEVERITY_LEVELS = [...PRIORITY_ORDER].reverse(); // Lowest → Highest

/**
 * The decision gate's five questions. Option names are the answer values.
 * Question names are not sent to the model, so instructions carry the full meaning.
 */
export function buildJevQuestions({ duplicates = [], teams = [] } = {}) {
  const questions = {
    decision: {
      type: 'choice',
      instructions:
        'Given an HDMI connection log analysis and the team context in the state, decide what the team should do with this failure report.',
      criteria: {
        new: 'Open a new bug ticket: a rule found a clear failure and no open ticket covers the same stage and rule.',
        add: 'Add this log as evidence to an existing open ticket that already covers the same failure.',
        hold: 'Do not write anything yet: the evidence is too thin or the log is missing stages, so more logs are needed.',
      },
    },
    evidence_sufficient: {
      type: 'noul',
      instructions:
        'Do the cited evidence lines in the state directly support the top-ranked cause, without needing information that is not in the log?',
      criteria: {
        true: 'The evidence lines show the failure itself (e.g. a failed training step followed by no video).',
        false: 'The evidence is indirect, too short, or the log could be explained by something not captured.',
      },
    },
    severity: {
      type: 'score',
      instructions: 'How severe is this display failure for the user, given the symptom and how far the connection got?',
      criteria: SEVERITY_LEVELS,
    },
  };

  if (duplicates.length) {
    const criteria = { none: 'None of the candidate tickets describes the same failure.' };
    duplicates.forEach((d) => {
      criteria[d.key] = `Existing ticket ${d.key}: ${d.summary}`;
    });
    questions.duplicate_of = {
      type: 'choice',
      instructions: 'Which existing ticket, if any, describes the same failure as this log?',
      criteria,
    };
  }

  if (teams.length > 1) {
    const criteria = {};
    teams.forEach((t) => {
      criteria[t.id] = `Team "${t.name}"${t.description ? `: ${t.description}` : ''}`;
    });
    questions.owner_team = {
      type: 'choice',
      instructions: 'Which team should own this HDMI display failure?',
      criteria,
    };
  }
  return questions;
}

/**
 * State sent to Jev. Only the analysis summary is sent, not the raw log, and no people's names or accountIds.
 * Jev is weak at counting, so numbers such as the evidence line count are precomputed.
 */
export function buildJevState(analysis, { duplicates = [], teams = [] } = {}) {
  return {
    symptom: analysis.header?.symptom ?? null,
    requested_mode: analysis.requestedMode,
    stages: analysis.stages.map((s) => `${s.label}: ${s.status}`),
    last_ok_stage: analysis.lastOk,
    first_failed_stage: analysis.firstFail,
    rule_hits: analysis.hits.map((h) => ({
      rule: `${h.id} ${h.title}`,
      suggested_priority: h.priority,
      evidence_line_count: h.evidence.length,
      evidence: h.evidence.map((e) => e.raw),
      possible_causes: h.causes,
    })),
    open_candidate_tickets: duplicates.map((d) => ({ key: d.key, summary: d.summary })),
    candidate_teams: teams.map((t) => t.name),
  };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function argmax(probabilities) {
  let best = null;
  for (const [key, p] of Object.entries(probabilities ?? {})) {
    if (num(p) === null) continue;
    if (!best || p > best.p) best = { key, p };
  }
  return best;
}

/** noul answer → { value: boolean, confidence } */
export function readNoul(answer) {
  const p = num(answer?.noul ?? answer?.probability);
  if (p === null) return null;
  return { value: p >= 0.5, confidence: Math.max(p, 1 - p), probability: p };
}

/** choice answer → { value, confidence }. Accepts either a per-option probability map or a choice + confidence. */
export function readChoice(answer) {
  if (!answer) return null;
  const probabilities = answer.probabilities ?? (typeof answer.choice === 'object' ? answer.choice : null);
  const best = argmax(probabilities);
  const value = typeof answer.choice === 'string' ? answer.choice : (answer.value ?? best?.key ?? null);
  if (value === null) return null;
  const confidence = num(answer.confidence) ?? num(probabilities?.[value]) ?? best?.p ?? 0;
  return { value, confidence, probabilities: probabilities ?? null };
}

/** score answer → { value: level name, confidence } */
export function readScore(answer, levels = SEVERITY_LEVELS) {
  if (!answer) return null;
  const probabilities = answer.probabilities ?? null;
  const best = argmax(probabilities);
  let value = typeof answer.level === 'string' ? answer.level : (best?.key ?? null);
  const score = num(answer.score ?? answer.value);
  if (!value && score !== null) {
    // Maps a continuous value in 0..1 or 0..(levels-1) to the nearest level.
    const max = levels.length - 1;
    const index = score <= 1 ? Math.round(score * max) : Math.round(score);
    value = levels[Math.min(max, Math.max(0, index))];
  }
  if (!value) return null;
  const confidence = num(answer.confidence) ?? best?.p ?? 0;
  return { value, confidence };
}

const READERS = { noul: readNoul, choice: readChoice, score: (a) => readScore(a) };

/** Turns the response body into { value, confidence } per question name. Unreadable answers are left out. */
export function readAnswers(body, questions) {
  const answers = {};
  for (const [name, question] of Object.entries(questions)) {
    const read = READERS[question.type]?.(body?.answers?.[name]);
    if (read) answers[name] = read;
  }
  return answers;
}

/**
 * Calls Jev once. Failures and timeouts are returned as { error } instead of thrown.
 */
export async function callJev({ state, questions, apiKey, model = DEFAULT_MODEL, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch }) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ error: `Jev response timed out (${timeoutMs}ms)` }), timeoutMs);
  });
  const request = (async () => {
    try {
      const response = await fetchImpl(JEV_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, state, questions }),
      });
      if (!response.ok) return { error: `Jev error (HTTP ${response.status})` };
      const body = await response.json();
      return { model: body.model ?? model, answers: readAnswers(body, questions) };
    } catch (err) {
      return { error: `Jev call failed (${err.message})` };
    }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
