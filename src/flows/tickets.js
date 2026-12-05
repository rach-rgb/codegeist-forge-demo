import { analyzeAndValidate } from '../core/analysis';
import { trimTimeline } from '../core/analysis/timeline';
import { buildEvidenceComment, buildTicketDraft, PRIORITY_ORDER } from '../core/analysis/ticket';
import { reproCount } from '../core/gate/verdict';
import { addComment, createIssue, getSiteUrl, issueUrl, setIssueProperty } from '../services/jira';
import { readVerdict, recordDecision } from './record';

/**
 * Jira 에 쓰는 업무 흐름: 새 티켓 만들기, 기존 티켓에 근거 추가.
 * Forge context 를 모르고 값(프로젝트 키, 로그, accountId)만 받으므로 리졸버와 Rovo action 이 같이 씁니다.
 * 둘 다 서버에서 로그를 다시 분석·검증한 결과만 씁니다.
 */

/** 이슈 속성 값 한도(32KB) 안에 들도록 원본 로그는 이 길이까지만 저장합니다. */
export const STORED_LOG_CHARS = 12000;
/** 저장하는 타임라인 이벤트 수. 그래도 크면 STORED_BUDGET_BYTES 안에 들 때까지 줄입니다. */
export const STORED_TIMELINE_EVENTS = 120;
const STORED_BUDGET_BYTES = 30 * 1024;
export const STORED_VERSION = 3;
const SUMMARY_MAX = 255;
/** 원클릭 데모로 만든 이슈의 라벨 (찾아서 지우기 쉽게) */
export const DEMO_ISSUE_LABEL = 'hdmi-demo-sample';
export const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

const fail = (error) => ({ error });

/** 내장 샘플에서 온 분석 표시. 패널이 Simulated 로 보여줍니다. */
export const sampleInfo = (sample) => ({ id: sample.id, title: sample.title, kind: sample.kind });

/**
 * 패널이 다시 그릴 수 있을 만큼만 남긴 분석 결과 (이슈 속성 저장용).
 * v2: timeline(이벤트 흐름)과 validation(근거 확인 결과), 근거별 verified.
 * v3: hypotheses(규칙·PC·Null 가설), edid(EDID 바이트 해석), causalValidation(인과 주장 검사 요약).
 * 이전 버전(v1·v2)에는 새 필드가 없으므로 화면은 없을 때를 견뎌야 합니다.
 * sample: 내장 샘플에서 온 분석이면 { id, title, kind } (원클릭 데모). 없으면 넣지 않습니다.
 */
export function toStoredAnalysis(analysis, text, { sample = null } = {}) {
  let stored = {
    ...(sample ? { sample: sampleInfo(sample) } : {}),
    version: STORED_VERSION,
    analyzedAt: new Date().toISOString(),
    verdict: analysis.verdict,
    header: analysis.header,
    requestedMode: analysis.requestedMode,
    eventCount: analysis.eventCount,
    stages: analysis.stages,
    lastOk: analysis.lastOk,
    firstFail: analysis.firstFail,
    hits: analysis.hits.map(({ id, title, stage, priority, condition, causes, evidence }) => ({
      id,
      title,
      stage,
      priority,
      condition,
      causes,
      evidence,
    })),
    timeline: trimTimeline(analysis.timeline ?? null, STORED_TIMELINE_EVENTS),
    validation: analysis.validation ?? null,
    hypotheses: analysis.hypotheses ?? [],
    edid: analysis.edid ?? null,
    causalValidation: analysis.causalValidation ?? null,
    log: text.slice(0, STORED_LOG_CHARS),
    logTruncated: text.length > STORED_LOG_CHARS,
  };
  // 32KB 한도: 넘으면 타임라인을 반씩 줄입니다.
  while (
    stored.timeline?.events.length &&
    Buffer.byteLength(JSON.stringify(stored)) > STORED_BUDGET_BYTES
  ) {
    stored = {
      ...stored,
      timeline: trimTimeline(stored.timeline, Math.floor(stored.timeline.events.length / 2)),
    };
  }
  return stored;
}

/** 서버에서 다시 분석하고 Validator 로 근거 줄을 확인합니다. dropped = 뺀 근거 줄 수 */
export function analyzeChecked(text) {
  const analysis = analyzeAndValidate(text);
  return { analysis, dropped: analysis.validation.dropped.length };
}

const droppedWarning = (dropped) =>
  `The Validator removed ${dropped} evidence line(s) that are not in the log.`;

/** 데모 이슈 설명 맨 위에 붙는 안내 (합성 로그·가상 기기) */
const demoNote = (sample) => ({
  type: 'paragraph',
  content: [
    {
      type: 'text',
      text: `Demo issue from the built-in sample "${sample.title}" (${sample.kind}). The log is synthetic and the devices are fictional.`,
      marks: [{ type: 'em' }],
    },
  ],
});

/**
 * 새 티켓: 다시 분석·검증하고 이슈를 만든 뒤 분석 결과(hdmi-analysis)와 판정 기록(hdmi-verdict)을 저장합니다.
 * @returns {Promise<{ key, url, issueType, warnings } | { error }>}
 */
export async function createTicketFromLog({
  projectKey,
  text,
  summary: wantedSummary,
  priority: wantedPriority,
  gate,
  accountId,
  sample = null,
}) {
  const { analysis, dropped } = analyzeChecked(text);
  const draft = buildTicketDraft(analysis);
  if (!draft) return fail('No problem was found in this log, so no ticket was created.');

  const summary =
    String(wantedSummary ?? '')
      .trim()
      .slice(0, SUMMARY_MAX) || draft.summary;
  const priority = PRIORITY_ORDER.includes(wantedPriority) ? wantedPriority : draft.priority;
  const description = sample
    ? { ...draft.description, content: [demoNote(sample), ...draft.description.content] }
    : draft.description;

  const created = await createIssue({
    projectKey,
    summary,
    priority,
    labels: sample ? [...draft.labels, DEMO_ISSUE_LABEL] : draft.labels,
    description,
  });
  if (created.error) return created;

  const warnings = [...created.warnings];
  if (dropped) warnings.push(droppedWarning(dropped));

  const saved = await setIssueProperty(created.key, toStoredAnalysis(analysis, text, { sample }));
  if (saved.error) warnings.push(`${saved.error}. The panel will not show the analysis.`);

  const verdictSaved = await recordDecision({
    issueKey: created.key,
    decision: 'new',
    analysis,
    gate,
    accountId,
  });
  if (verdictSaved.error)
    warnings.push(`Could not save the decision record (${verdictSaved.error}).`);

  return { ...created, warnings };
}

/** 같은 프로젝트의 이슈 키인지 (대문자로 맞춘 키, 아니면 null) */
export function projectIssueKey(issueKey, projectKey) {
  const key = String(issueKey ?? '')
    .trim()
    .toUpperCase();
  return ISSUE_KEY.test(key) && key.startsWith(`${projectKey}-`) ? key : null;
}

/**
 * 기존 티켓에 근거 추가: 같은 프로젝트의 이슈에만 근거 코멘트를 달고 판정 기록을 덧붙입니다.
 * @returns {Promise<{ key, url, reproCount, warnings } | { error }>}
 */
export async function addEvidenceToIssue({ projectKey, issueKey, text, gate, accountId }) {
  const key = projectIssueKey(issueKey, projectKey);
  if (!key) return fail(`Pick an issue key from this project (${projectKey}).`);

  const { analysis, dropped } = analyzeChecked(text ?? '');
  if (analysis.verdict !== 'issue')
    return fail('No problem was found in this log, so no evidence was added.');

  const existing = await readVerdict(key);
  if (existing.error) return existing;
  const count = reproCount(existing.value) + 1;

  const comment = await addComment(key, buildEvidenceComment(analysis, { reproCount: count }));
  if (comment.error) return comment;

  const warnings = [];
  if (dropped) warnings.push(droppedWarning(dropped));
  const saved = await recordDecision({
    issueKey: key,
    decision: 'add',
    analysis,
    gate,
    accountId,
    existing: existing.value,
  });
  if (saved.error) warnings.push(`Could not save the decision record (${saved.error}).`);

  const siteUrl = await getSiteUrl();
  return { key, url: issueUrl(siteUrl, key), reproCount: count, warnings };
}
