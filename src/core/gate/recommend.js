import { PRIORITY_ORDER } from '../analysis/rules';
import { buildSummary, summarySuffix, summaryTag } from '../analysis/ticket';

/**
 * 판정 게이트 (순수 함수).
 * 분석 결과와 팀 맥락(중복 후보·담당 팀)으로 결정을 추천하고,
 * 판단 제공자(Jev)의 답이 있으면 확신도가 기준 이상인 답만 덮어씁니다.
 */

/** 결정 키 → 이름 */
export const DECISION_LABELS = {
  new: 'File a new ticket',
  add: 'Add evidence to an existing ticket',
  hold: 'Hold (request more logs)',
  normal: 'Normal (no ticket needed)',
};
export const DECISION_KEYS = Object.keys(DECISION_LABELS);

/** 1순위 규칙의 근거 줄이 이보다 적으면 "로그만으로 판단하기 어렵다"고 보고 보류를 추천합니다. */
export const MIN_EVIDENCE_LINES = 3;
export const DEFAULT_THRESHOLD = 0.8;

const primaryOf = (analysis) => analysis?.hits?.[0] ?? null;
/**
 * 같은 규칙 티켓의 요약 접두어. buildSummary 가 만드는 "[HDMI R4] ..." 의 앞부분입니다.
 * Teamwork Graph 의 JiraWorkItem 에는 라벨이 없어 이 접두어로 중복을 찾습니다.
 */
export function duplicatePrefix(analysis) {
  const primary = primaryOf(analysis);
  return primary ? summaryTag(primary.id) : null;
}

/**
 * 작업 항목 목록에서 같은 규칙의 티켓만 남깁니다 (키 기준 중복 제거).
 * 포트·모드까지 같은 요약을 앞에 둡니다. 추천 대상은 첫 번째 후보입니다.
 */
export function matchDuplicates(analysis, items = []) {
  const prefix = duplicatePrefix(analysis);
  if (!prefix) return [];
  const suffix = summarySuffix(analysis);
  const summary = buildSummary(analysis);
  const exact = (item) => (suffix ? item.summary.endsWith(suffix) : item.summary === summary);
  const seen = new Set();
  return items
    .filter((item) => {
      if (!item?.key || seen.has(item.key)) return false;
      if (!String(item.summary ?? '').startsWith(prefix)) return false;
      seen.add(item.key);
      return true;
    })
    .sort((a, b) => Number(exact(b)) - Number(exact(a)));
}

/** 보류일 때 화면에 보여줄 "더 필요한 로그" 안내 */
export function holdHints(analysis) {
  const hints = [];
  const missing = analysis.stages.filter((s) => s.status === 'missing').map((s) => s.label);
  if (missing.length)
    hints.push(
      `Stages not in the log: ${missing.join(', ')}. Please collect logs covering those stages.`,
    );
  if (!analysis.header?.symptom)
    hints.push('Add a symptom (what the user saw) to the header line.');
  if (!analysis.requestedMode)
    hints.push('There is no MODE_REQUEST line (the mode the source asked for).');
  if (analysis.unknownLines?.length)
    hints.push(`Fix ${analysis.unknownLines.length} unrecognized lines to match the format.`);
  if (!hints.length) hints.push('Reproduce the same symptom 2-3 more times and collect the logs.');
  return hints;
}

/**
 * 규칙 기반 추천. Jev 가 없거나 확신이 낮을 때의 기본값입니다.
 * @returns {{ decision, reasons: string[], duplicateKey: string|null, priority: string|null }}
 */
export function ruleRecommendation(analysis, duplicates = []) {
  if (analysis.verdict === 'normal') {
    return {
      decision: 'normal',
      reasons: ['No rule matched and the connection reached VIDEO ON.'],
      duplicateKey: null,
      priority: null,
    };
  }
  const primary = primaryOf(analysis);
  if (!primary) {
    return {
      decision: 'hold',
      reasons: ['No rule matched, but there is no VIDEO ON either. The log is not enough.'],
      duplicateKey: null,
      priority: null,
    };
  }
  if (primary.evidence.length < MIN_EVIDENCE_LINES) {
    return {
      decision: 'hold',
      reasons: [
        `Top rule ${primary.id} has only ${primary.evidence.length} evidence line(s) (minimum ${MIN_EVIDENCE_LINES}).`,
      ],
      duplicateKey: null,
      priority: primary.priority,
    };
  }
  if (duplicates.length) {
    return {
      decision: 'add',
      reasons: [
        `Ticket ${duplicates[0].key} already covers the same stage and rule (${primary.id}).`,
      ],
      duplicateKey: duplicates[0].key,
      priority: primary.priority,
    };
  }
  return {
    decision: 'new',
    reasons: [
      `${primary.id} ${primary.title} · ${primary.evidence.length} evidence lines · no open ticket for this stage`,
    ],
    duplicateKey: null,
    priority: primary.priority,
  };
}

const confident = (answer, threshold) =>
  answer && answer.value !== undefined && answer.value !== null && answer.confidence >= threshold;

/**
 * 규칙 추천에 판단 제공자의 답을 합칩니다.
 * 확신도가 기준 이상인 답만 기본값이 되고, 나머지는 규칙 값을 쓰며 lowConfidence 에 남깁니다.
 * @param judgement { provider, answers? } — answers 는 { decision, duplicate_of, evidence_sufficient, severity, owner_team } 각각 { value, confidence }
 */
export function mergeJudgement(
  rule,
  judgement,
  { threshold = DEFAULT_THRESHOLD, duplicates = [], teams = [] } = {},
) {
  const merged = {
    decision: rule.decision,
    duplicateKey: rule.duplicateKey,
    priority: rule.priority,
    teamId: teams[0]?.id ?? null,
    source: { decision: 'rule', duplicateKey: 'rule', priority: 'rule', teamId: 'rule' },
    lowConfidence: [],
  };
  const answers = judgement?.answers;
  if (!answers || rule.decision === 'normal') return merged;

  const take = (name, field, valid) => {
    const answer = answers[name];
    if (!answer) return;
    if (confident(answer, threshold) && valid(answer.value)) {
      merged[field] = answer.value;
      merged.source[field] = 'jev';
    } else {
      merged.lowConfidence.push(name);
    }
  };

  take('decision', 'decision', (v) => ['new', 'add', 'hold'].includes(v));
  take('duplicate_of', 'duplicateKey', (v) => v === 'none' || duplicates.some((d) => d.key === v));
  if (merged.duplicateKey === 'none') merged.duplicateKey = null;
  take('severity', 'priority', (v) => PRIORITY_ORDER.includes(v));
  take('owner_team', 'teamId', (v) => teams.some((t) => t.id === v));

  // "근거 추가" 인데 대상이 없으면 규칙 기준 대상, 그것도 없으면 새 티켓으로 되돌립니다.
  if (merged.decision === 'add' && !merged.duplicateKey) {
    merged.duplicateKey = duplicates[0]?.key ?? null;
    if (!merged.duplicateKey) {
      merged.decision = 'new';
      merged.source.decision = 'rule';
    }
  }
  const sufficient = answers.evidence_sufficient;
  if (
    confident(sufficient, threshold) &&
    sufficient.value === false &&
    merged.decision !== 'hold'
  ) {
    merged.nullHypothesis = true;
  }
  return merged;
}
