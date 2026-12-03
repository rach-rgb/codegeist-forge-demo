import { PRIORITY_ORDER } from '../analysis/rules';
import { buildSummary } from '../analysis/ticket';

/**
 * 판정 게이트 (순수 함수).
 * 분석 결과와 팀 맥락(중복 후보·담당 팀)으로 결정을 추천하고,
 * 판단 제공자(Jev)의 답이 있으면 확신도가 기준 이상인 답만 덮어씁니다.
 */

export const DECISIONS = {
  new: '새 티켓 발행',
  add: '기존 티켓에 근거 추가',
  hold: '보류 (추가 로그 요청)',
  normal: '정상 (티켓 불필요)',
};
export const DECISION_KEYS = Object.keys(DECISIONS);

/** 1순위 규칙의 근거 줄이 이보다 적으면 "로그만으로 판단하기 어렵다"고 보고 보류를 추천합니다. */
export const MIN_EVIDENCE_LINES = 3;
export const DEFAULT_THRESHOLD = 0.8;

const primaryOf = (analysis) => analysis?.hits?.[0] ?? null;
const stageLabel = (analysis, stageId) =>
  analysis.stages.find((s) => s.id === stageId)?.label ?? stageId;

/**
 * 같은 단계·같은 규칙 티켓의 요약 접두어. buildSummary 가 만드는 "[HDMI] <단계>: <규칙 제목>" 과 같습니다.
 * Teamwork Graph 의 JiraWorkItem 에는 라벨이 없어 이 접두어로 중복을 찾습니다.
 */
export function duplicatePrefix(analysis) {
  const primary = primaryOf(analysis);
  if (!primary) return null;
  return `[HDMI] ${stageLabel(analysis, primary.stage)}: ${primary.title}`;
}

/**
 * 작업 항목 목록에서 같은 접두어의 티켓만 남깁니다 (키 기준 중복 제거).
 * 포트·모드까지 같은 요약(앱이 만들 요약과 똑같은 것)을 앞에 둡니다. 추천 대상은 첫 번째 후보입니다.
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

/** 보류일 때 화면에 보여줄 "더 필요한 로그" 안내 */
export function holdHints(analysis) {
  const hints = [];
  const missing = analysis.stages.filter((s) => s.status === 'missing').map((s) => s.label);
  if (missing.length) hints.push(`로그에 없는 단계: ${missing.join(', ')}. 해당 구간 로그를 더 받아 주세요.`);
  if (!analysis.header?.symptom) hints.push('머리줄에 symptom (사용자가 본 증상)을 적어 주세요.');
  if (!analysis.requestedMode) hints.push('소스가 요청한 모드(MODE_REQUEST) 줄이 없습니다.');
  if (analysis.unknownLines?.length) hints.push(`인식 못 한 줄 ${analysis.unknownLines.length}개를 형식에 맞게 고쳐 주세요.`);
  if (!hints.length) hints.push('같은 증상을 2~3회 더 재현해 로그를 모아 주세요.');
  return hints;
}

/**
 * 규칙 기반 추천. Jev 가 없거나 확신이 낮을 때의 기본값입니다.
 * @returns {{ decision, reasons: string[], duplicateKey: string|null, priority: string|null }}
 */
export function ruleRecommendation(analysis, duplicates = []) {
  if (analysis.verdict === 'normal') {
    return { decision: 'normal', reasons: ['걸린 규칙이 없고 VIDEO ON 까지 갔습니다.'], duplicateKey: null, priority: null };
  }
  const primary = primaryOf(analysis);
  if (!primary) {
    return {
      decision: 'hold',
      reasons: ['걸린 규칙이 없는데 VIDEO ON 도 없습니다. 로그가 부족합니다.'],
      duplicateKey: null,
      priority: null,
    };
  }
  if (primary.evidence.length < MIN_EVIDENCE_LINES) {
    return {
      decision: 'hold',
      reasons: [`1순위 규칙 ${primary.id} 의 근거 줄이 ${primary.evidence.length}줄뿐입니다 (기준 ${MIN_EVIDENCE_LINES}줄).`],
      duplicateKey: null,
      priority: primary.priority,
    };
  }
  if (duplicates.length) {
    return {
      decision: 'add',
      reasons: [`같은 단계·같은 규칙(${primary.id})의 티켓 ${duplicates[0].key} 이(가) 이미 있습니다.`],
      duplicateKey: duplicates[0].key,
      priority: primary.priority,
    };
  }
  return {
    decision: 'new',
    reasons: [`${primary.id} ${primary.title} · 근거 ${primary.evidence.length}줄 · 같은 단계의 열린 티켓 없음`],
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

  // "근거 추가" 인데 대상이 없으면 규칙 기준 대상, 그것도 없으면 새 티켓으로 되돌립니다.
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
