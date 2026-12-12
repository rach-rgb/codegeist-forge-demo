import { minEvidenceOf } from '../analysis/rules';
import { buildSummary, summarySuffix, summaryTag } from '../analysis/ticket';
import { CAPTURE_HINTS } from '../constant/stages';
import { isPcWindowsCapture } from '../analysis/stages';
import { recommendAssignee } from './history';
import { VERDICT } from '../constant/verdict';
import { STAGE_STATUS } from '../constant/stages';

/**
 * 판정 게이트 (순수 함수).
 * 분석 결과와 팀 맥락(중복 후보·담당 팀)으로 결정을 추천합니다.
 */

/** 결정 키 → 이름 */
export const DECISION_LABELS = {
  new: 'File a new ticket',
  add: 'Add evidence to an existing ticket',
  hold: 'Hold (request more logs)',
  normal: 'Normal (no ticket needed)',
};
export const DECISION_KEYS = Object.keys(DECISION_LABELS);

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
  const missing = analysis.stages
    .filter((s) => s.status === STAGE_STATUS.MISSING)
    .map((s) => s.label);
  if (missing.length)
    hints.push(
      `Stages not in the log: ${missing.join(', ')}. Please collect logs covering those stages.`,
    );
  const capture = String(analysis.header?.capture ?? '').toLowerCase();
  // Windows 는 요청 모드를 기록하지 않고, 증상 요청은 출처 안내(CAPTURE_HINTS)에 들어 있습니다.
  const pcWindows = isPcWindowsCapture(capture);
  if (!analysis.header?.symptom && !pcWindows)
    hints.push('Add a symptom (what the user saw) to the header line.');
  if (!analysis.requestedMode && !pcWindows)
    hints.push('There is no MODE_REQUEST line (the mode the source asked for).');
  const captureHint = CAPTURE_HINTS[capture];
  if (captureHint) hints.push(captureHint);
  if (analysis.unknownLines?.length)
    hints.push(`Fix ${analysis.unknownLines.length} unrecognized lines to match the format.`);
  if (!hints.length) hints.push('Reproduce the same symptom 2-3 more times and collect the logs.');
  return hints;
}

/**
 * 규칙 기반 추천.
 * @returns {{ decision, reasons: string[], duplicateKey: string|null, priority: string|null }}
 */
export function ruleRecommendation(analysis, duplicates = []) {
  if (analysis.verdict === VERDICT.NORMAL) {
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
  // 1순위 규칙의 근거 줄이 그 규칙의 최소보다 적으면 "로그만으로 판단하기 어렵다"고 보고 보류를 추천합니다.
  const minEvidence = minEvidenceOf(primary);
  if (primary.evidence.length < minEvidence) {
    return {
      decision: 'hold',
      reasons: [
        `Top rule ${primary.id} has only ${primary.evidence.length} evidence line(s) (minimum ${minEvidence}).`,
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

/**
 * 사람이 고른 결정이 서버의 판정 게이트 권고와 다르면, 사람이 권고를 보고 바꿨다는 표시(override)가 있어야 합니다.
 * 화면이 받은 권고가 그 사이 바뀐 경우(다른 사람이 중복 티켓을 만든 경우 등)도 여기서 걸러 화면이 새 권고를 보게 합니다.
 * @returns {string|null} 막아야 하면 사용자에게 보여줄 문구, 아니면 null
 */
export function overrideError(recommendation, chosen, override) {
  const recommended = recommendation?.decision;
  if (!recommended || recommended === chosen || override === true) return null;
  return `The decision gate now recommends "${DECISION_LABELS[recommended] ?? recommended}". Review it, then confirm your choice again.`;
}

/** 규칙 추천에 담당 팀 후보(첫째가 추천)와 최적 담당자(Teamwork Graph 기준)를 붙여 화면이 쓰는 추천 모양으로 만듭니다. */
export const recommendFromRule = (rule, teams = []) => ({
  decision: rule.decision,
  reasons: rule.reasons,
  duplicateKey: rule.duplicateKey,
  priority: rule.priority,
  teamId: teams[0]?.id ?? null,
  assignee: recommendAssignee(teams),
});
