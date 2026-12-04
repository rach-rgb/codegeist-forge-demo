import { fetch } from '@forge/api';
import { t } from '../i18n';
import { PRIORITY_ORDER } from '../core/analysis/rules';

/**
 * Jev (TypeSafe AI 의 판단 전용 모델) 클라이언트. **기본으로 꺼져 있습니다.**
 *
 * 켜는 방법 (둘 다 필요):
 *   1. manifest.yml 의 permissions.external.fetch.backend 에 api.typesafe.ai 주석을 풉니다
 *      (egress 추가 → 메이저 버전 업그레이드·재동의, Runs on Atlassian 자격 상실)
 *   2. forge variables set --encrypt TYPESAFE_API_KEY <키>
 *
 * 요청: POST /v1/systemone { model, state, questions } → { answers: { <질문 이름>: {...} } }
 * 질문 유형: noul(예/아니오 확률), choice(보기 중 하나 + 확신도), score(순서 있는 단계).
 * 응답 필드 이름은 공개 문서 예시(noul) 기준이고, choice/score 는 여러 모양을 받아들이도록 읽습니다.
 */

export const JEV_URL = 'https://api.typesafe.ai/v1/systemone';
export const DEFAULT_MODEL = 'jev-latest';
export const DEFAULT_TIMEOUT_MS = 3000;
const SEVERITY_LEVELS = [...PRIORITY_ORDER].reverse(); // Lowest → Highest

/**
 * 판정 게이트의 다섯 질문. 보기 이름이 곧 답의 값입니다.
 * 질문 이름은 모델에 전달되지 않으므로 instructions 에 뜻을 모두 적습니다.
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
        false:
          'The evidence is indirect, too short, or the log could be explained by something not captured.',
      },
    },
    severity: {
      type: 'score',
      instructions:
        'How severe is this display failure for the user, given the symptom and how far the connection got?',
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
 * Jev 에 보낼 state. 원본 로그 대신 분석 요약만 보내고, 사람 이름·accountId 는 넣지 않습니다.
 * Jev 는 개수 세기에 약하므로 근거 줄 수 같은 수치는 미리 계산해 넣습니다.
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

/** noul 답 → { value: boolean, confidence } */
export function readNoul(answer) {
  const p = num(answer?.noul ?? answer?.probability);
  if (p === null) return null;
  return { value: p >= 0.5, confidence: Math.max(p, 1 - p), probability: p };
}

/** choice 답 → { value, confidence }. 보기별 확률 맵이나 선택값 + 확신도 모양을 모두 받습니다. */
export function readChoice(answer) {
  if (!answer) return null;
  const probabilities =
    answer.probabilities ?? (typeof answer.choice === 'object' ? answer.choice : null);
  const best = argmax(probabilities);
  const value =
    typeof answer.choice === 'string' ? answer.choice : (answer.value ?? best?.key ?? null);
  if (value === null) return null;
  const confidence = num(answer.confidence) ?? num(probabilities?.[value]) ?? best?.p ?? 0;
  return { value, confidence, probabilities: probabilities ?? null };
}

/** score 답 → { value: 단계 이름, confidence } */
export function readScore(answer, levels = SEVERITY_LEVELS) {
  if (!answer) return null;
  const probabilities = answer.probabilities ?? null;
  const best = argmax(probabilities);
  let value = typeof answer.level === 'string' ? answer.level : (best?.key ?? null);
  const score = num(answer.score ?? answer.value);
  if (!value && score !== null) {
    // 0~1 또는 0~(단계 수-1) 연속값을 가장 가까운 단계로 옮깁니다.
    const max = levels.length - 1;
    const index = score <= 1 ? Math.round(score * max) : Math.round(score);
    value = levels[Math.min(max, Math.max(0, index))];
  }
  if (!value) return null;
  const confidence = num(answer.confidence) ?? best?.p ?? 0;
  return { value, confidence };
}

const READERS = { noul: readNoul, choice: readChoice, score: (a) => readScore(a) };

/** 응답 본문을 질문 이름별 { value, confidence } 로 바꿉니다. 읽지 못한 답은 빠집니다. */
export function readAnswers(body, questions) {
  const answers = {};
  for (const [name, question] of Object.entries(questions)) {
    const read = READERS[question.type]?.(body?.answers?.[name]);
    if (read) answers[name] = read;
  }
  return answers;
}

/**
 * Jev 를 한 번 호출합니다. 실패·시간 초과는 throw 하지 않고 { error } 로 돌려줍니다.
 */
export async function callJev({
  state,
  questions,
  apiKey,
  model = DEFAULT_MODEL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ error: t('jev.timeout', { ms: timeoutMs }) }), timeoutMs);
  });
  const request = (async () => {
    try {
      const response = await fetchImpl(JEV_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, state, questions }),
      });
      if (!response.ok) return { error: t('jev.httpError', { status: response.status }) };
      const body = await response.json();
      return { model: body.model ?? model, answers: readAnswers(body, questions) };
    } catch (err) {
      return { error: t('jev.callFailed', { error: err.message }) };
    }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
