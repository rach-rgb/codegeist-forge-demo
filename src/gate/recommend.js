import { PRIORITY_ORDER } from '../analysis/rules';
import { buildSummary } from '../analysis/ticket';

/**
 * Decision gate (pure functions).
 * Recommends a decision from the analysis and the team context (duplicate candidates, owner team).
 * If a judgement provider (Jev) answered, only answers at or above the confidence threshold override the rule values.
 */

export const DECISIONS = {
  new: 'File a new ticket',
  add: 'Add evidence to an existing ticket',
  hold: 'Hold (request more logs)',
  normal: 'Normal (no ticket needed)',
};
export const DECISION_KEYS = Object.keys(DECISIONS);

/** If the top rule has fewer evidence lines than this, the log alone is not enough to decide and hold is recommended. */
export const MIN_EVIDENCE_LINES = 3;
export const DEFAULT_THRESHOLD = 0.8;

const primaryOf = (analysis) => analysis?.hits?.[0] ?? null;
const stageLabel = (analysis, stageId) =>
  analysis.stages.find((s) => s.id === stageId)?.label ?? stageId;

/**
 * Summary prefix for tickets of the same stage and rule. Same as the "[HDMI] <stage>: <rule title>" built by buildSummary.
 * Teamwork Graph JiraWorkItem has no labels, so duplicates are found by this prefix.
 */
export function duplicatePrefix(analysis) {
  const primary = primaryOf(analysis);
  if (!primary) return null;
  return `[HDMI] ${stageLabel(analysis, primary.stage)}: ${primary.title}`;
}

/**
 * Keeps only work items with the same prefix (deduplicated by key).
 * Summaries that also match port and mode (identical to the summary the app would create) come first. The first candidate is the recommended target.
 */
export function matchDuplicates(analysis, items = []) {
  const prefix = duplicatePrefix(analysis);
  if (!prefix) return [];
  const exact = buildSummary(analysis);
  const seen = new Set();
  return items
    .filter((item) => {
      if (!item?.key || seen.has(item.key)) return false;
      if (!String(item.summary ?? '').startsWith(prefix)) return false;
      seen.add(item.key);
      return true;
    })
    .sort((a, b) => Number(b.summary === exact) - Number(a.summary === exact));
}

/** "Logs still needed" hints shown when holding */
export function holdHints(analysis) {
  const hints = [];
  const missing = analysis.stages.filter((s) => s.status === 'missing').map((s) => s.label);
  if (missing.length) hints.push(`Stages not in the log: ${missing.join(', ')}. Please collect logs covering those stages.`);
  if (!analysis.header?.symptom) hints.push('Add a symptom (what the user saw) to the header line.');
  if (!analysis.requestedMode) hints.push('There is no MODE_REQUEST line (the mode the source asked for).');
  if (analysis.unknownLines?.length) hints.push(`Fix the format of ${analysis.unknownLines.length} unrecognized line(s).`);
  if (!hints.length) hints.push('Reproduce the same symptom 2-3 more times and collect the logs.');
  return hints;
}

/**
 * Rule-based recommendation. The default when Jev is off or not confident.
 * @returns {{ decision, reasons: string[], duplicateKey: string|null, priority: string|null }}
 */
export function ruleRecommendation(analysis, duplicates = []) {
  if (analysis.verdict === 'normal') {
    return { decision: 'normal', reasons: ['No rule matched and the connection reached VIDEO ON.'], duplicateKey: null, priority: null };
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
      reasons: [`Top rule ${primary.id} has only ${primary.evidence.length} evidence line(s) (minimum ${MIN_EVIDENCE_LINES}).`],
      duplicateKey: null,
      priority: primary.priority,
    };
  }
  if (duplicates.length) {
    return {
      decision: 'add',
      reasons: [`Ticket ${duplicates[0].key} already covers the same stage and rule (${primary.id}).`],
      duplicateKey: duplicates[0].key,
      priority: primary.priority,
    };
  }
  return {
    decision: 'new',
    reasons: [`${primary.id} ${primary.title} · ${primary.evidence.length} evidence lines · no open ticket for this stage`],
    duplicateKey: null,
    priority: primary.priority,
  };
}

const confident = (answer, threshold) =>
  answer && answer.value !== undefined && answer.value !== null && answer.confidence >= threshold;

/**
 * Merges the judgement provider's answers into the rule recommendation.
 * Only answers at or above the confidence threshold become the default; the rest keep the rule value and are listed in lowConfidence.
 * @param judgement { provider, answers? } — answers: { decision, duplicate_of, evidence_sufficient, severity, owner_team }, each { value, confidence }
 */
export function mergeJudgement(rule, judgement, { threshold = DEFAULT_THRESHOLD, duplicates = [], teams = [] } = {}) {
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

  // "Add evidence" without a target falls back to the rule target, and without that to a new ticket.
  if (merged.decision === 'add' && !merged.duplicateKey) {
    merged.duplicateKey = duplicates[0]?.key ?? null;
    if (!merged.duplicateKey) {
      merged.decision = 'new';
      merged.source.decision = 'rule';
    }
  }
  const sufficient = answers.evidence_sufficient;
  if (confident(sufficient, threshold) && sufficient.value === false && merged.decision !== 'hold') {
    merged.nullHypothesis = true;
  }
  return merged;
}
