import { analyzeAndValidate } from '../core/analysis';
import { trimTimeline } from '../core/analysis/timeline';
import {
  buildEvidenceComment,
  buildOutcomeComment,
  buildTicketDraft,
  PRIORITY_ORDER,
} from '../core/analysis/ticket';
import { appendOutcome, OUTCOME_KEYS, OUTCOME_LABELS, reproCount } from '../core/gate/verdict';
import { readVerdict, recordDecision } from '../flows/record';
import { runGate } from '../flows/runGate';
import { SAMPLES } from '../data/samples';
import { loadDemoHistory as runLoadDemoHistory } from '../demo/loader';
import {
  addComment,
  createIssue,
  getIssueProperty,
  getSiteUrl,
  issueUrl,
  setIssueProperty,
  VERDICT_PROPERTY,
} from '../services/jira';

/** 이슈 속성 값 한도(32KB) 안에 들도록 원본 로그는 이 길이까지만 저장합니다. */
export const STORED_LOG_CHARS = 12000;
/** 저장하는 타임라인 이벤트 수. 그래도 크면 STORED_BUDGET_BYTES 안에 들 때까지 줄입니다. */
export const STORED_TIMELINE_EVENTS = 120;
const STORED_BUDGET_BYTES = 30 * 1024;
export const STORED_VERSION = 2;
const SUMMARY_MAX = 255;
/** 원클릭 데모가 쓰는 기본 샘플 */
export const DEFAULT_SAMPLE_ID = 'frl-fallback';
/** 원클릭 데모로 만든 이슈의 라벨 (찾아서 지우기 쉽게) */
export const DEMO_ISSUE_LABEL = 'hdmi-demo-sample';
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

const fail = (error) => ({ error });
const NO_PROJECT = 'Could not find the project. Run this from the project page.';
const NO_LOG = 'Paste a log or pick a sample.';
const NO_ISSUE = 'Could not find the issue context.';
/** 프로젝트 페이지 context 의 프로젝트 ({ key, id }), 없으면 null */
const projectOf = (context) =>
  context?.extension?.project?.key ? context.extension.project : null;
const issueKeyOf = (context) => context?.extension?.issue?.key ?? null;

/** 내장 샘플 (없으면 기본 샘플). 모르는 id 면 null */
const findSample = (sampleId) =>
  SAMPLES.find((s) => s.id === (sampleId ?? DEFAULT_SAMPLE_ID)) ?? null;
/** 내장 샘플에서 온 분석 표시. 패널이 Simulated 로 보여줍니다. */
const sampleInfo = (sample) => ({ id: sample.id, title: sample.title, kind: sample.kind });

/** invoke('getSamples'): 내장 샘플 로그 목록 */
export async function getSamples() {
  return { samples: SAMPLES };
}

/** invoke('analyzeLog', { text }): 저장 없이 분석 결과와 티켓 초안만 돌려줍니다. */
export async function analyzeLog({ payload }) {
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  const analysis = analyzeAndValidate(text);
  return { analysis, draft: buildTicketDraft(analysis), priorities: PRIORITY_ORDER };
}

/**
 * 패널이 다시 그릴 수 있을 만큼만 남긴 분석 결과 (이슈 속성 저장용).
 * v2: timeline(이벤트 흐름)과 validation(근거 확인 결과), 근거별 verified 를 더했습니다.
 * v1(이전에 만든 티켓)에는 이 둘이 없으므로 화면은 없을 때를 견뎌야 합니다.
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
function analyzeChecked(text) {
  const analysis = analyzeAndValidate(text);
  return { analysis, dropped: analysis.validation.dropped.length };
}

/**
 * invoke('getDecision', { text }): 판정 게이트. 흐름은 flows/runGate 에 있고 여기서는 context 만 읽습니다.
 */
export async function getDecision({ payload, context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  const { gate } = await runGate({
    text,
    projectKey: project.key,
    projectId: project.id,
    cloudId: context?.cloudId,
  });
  return { gate };
}

/**
 * invoke('createTicket', { text, summary?, priority?, gate? }):
 * 서버에서 로그를 다시 분석해 이슈를 만들고, 분석 결과와 판정 기록을 이슈 속성에 저장합니다.
 * 화면에서는 요약·우선순위와 판정 정보(기록용)만 받습니다.
 */
export async function createTicket({ payload, context }) {
  const projectKey = projectOf(context)?.key;
  if (!projectKey) return fail(NO_PROJECT);
  return createTicketFromLog({
    projectKey,
    text: payload?.text ?? '',
    summary: payload?.summary,
    priority: payload?.priority,
    gate: payload?.gate,
    accountId: context?.accountId,
  });
}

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

/** createTicket 과 createDemoIssue 가 같이 씁니다: 다시 분석·검증하고 이슈를 만든 뒤 분석 결과와 판정 기록을 저장합니다. */
async function createTicketFromLog({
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
  if (dropped)
    warnings.push(`The Validator removed ${dropped} evidence line(s) that are not in the log.`);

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

/**
 * invoke('createDemoIssue', { sampleId? }): 프로젝트 페이지의 원클릭 데모.
 * 내장 샘플(기본: FRL 폴백)로 createTicket 과 같은 흐름을 돌리되 판정 게이트는 건너뜁니다.
 * 샘플은 서버에서 고르고 화면은 id 만 보냅니다.
 */
export async function createDemoIssue({ payload, context }) {
  const projectKey = projectOf(context)?.key;
  if (!projectKey) return fail(NO_PROJECT);
  const sample = findSample(payload?.sampleId);
  if (!sample) return fail('Unknown sample.');
  const created = await createTicketFromLog({
    projectKey,
    text: sample.text,
    accountId: context?.accountId,
    sample,
  });
  return created.error ? created : { ...created, sample: sampleInfo(sample) };
}

/**
 * invoke('addEvidence', { text, issueKey, gate? }): "기존 티켓에 근거 추가".
 * 같은 프로젝트의 이슈에만 코멘트를 달고 판정 기록을 덧붙입니다.
 */
export async function addEvidence({ payload, context }) {
  const projectKey = projectOf(context)?.key;
  if (!projectKey) return fail(NO_PROJECT);
  const issueKey = String(payload?.issueKey ?? '')
    .trim()
    .toUpperCase();
  if (!ISSUE_KEY.test(issueKey) || !issueKey.startsWith(`${projectKey}-`)) {
    return fail(`Pick an issue key from this project (${projectKey}).`);
  }

  const { analysis, dropped } = analyzeChecked(payload?.text ?? '');
  if (analysis.verdict !== 'issue')
    return fail('No problem was found in this log, so no evidence was added.');

  const existing = await readVerdict(issueKey);
  if (existing.error) return existing;
  const count = reproCount(existing.value) + 1;

  const comment = await addComment(issueKey, buildEvidenceComment(analysis, { reproCount: count }));
  if (comment.error) return comment;

  const warnings = [];
  if (dropped)
    warnings.push(`The Validator removed ${dropped} evidence line(s) that are not in the log.`);
  const saved = await recordDecision({
    issueKey,
    decision: 'add',
    analysis,
    gate: payload?.gate,
    accountId: context?.accountId,
    existing: existing.value,
  });
  if (saved.error) warnings.push(`Could not save the decision record (${saved.error}).`);

  const siteUrl = await getSiteUrl();
  return { key: issueKey, url: issueUrl(siteUrl, issueKey), reproCount: count, warnings };
}

/** invoke('getIssueAnalysis'): 이슈 패널용. 저장된 분석 결과와 판정 기록 (없으면 null) */
export async function getIssueAnalysis({ context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const [analysis, verdict] = await Promise.all([
    getIssueProperty(issueKey),
    readVerdict(issueKey),
  ]);
  if (analysis.error) return analysis;
  return {
    issueKey,
    analysis: analysis.value,
    verdict: verdict.error ? null : verdict.value,
    outcomes: OUTCOME_LABELS,
  };
}

/**
 * invoke('loadSampleAnalysis', { sampleId? }): 빈 이슈 패널의 원클릭 데모.
 * 내장 샘플의 분석 결과를 지금 이슈에 Simulated 표시와 함께 저장합니다. 이미 분석이 있으면 덮어쓰지 않고,
 * 그 밖에는 아무것도 쓰지 않습니다 (코멘트·판정 기록 없음). getIssueAnalysis 와 같은 모양을 돌려줍니다.
 */
export async function loadSampleAnalysis({ payload, context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const sample = findSample(payload?.sampleId);
  if (!sample) return fail('Unknown sample.');

  const [existing, verdict] = await Promise.all([
    getIssueProperty(issueKey),
    readVerdict(issueKey),
  ]);
  if (existing.error) return existing;
  if (existing.value) {
    return fail('This issue already has an analysis, so the sample was not loaded.');
  }

  const { analysis } = analyzeChecked(sample.text);
  const stored = toStoredAnalysis(analysis, sample.text, { sample });
  const saved = await setIssueProperty(issueKey, stored);
  if (saved.error) return saved;
  return {
    issueKey,
    analysis: stored,
    verdict: verdict.error ? null : verdict.value,
    outcomes: OUTCOME_LABELS,
  };
}

/** invoke('recordOutcome', { outcome }): 이슈 패널에서 재현 결과(Verdict)를 남깁니다. */
export async function recordOutcome({ payload, context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const outcome = payload?.outcome;
  if (!OUTCOME_KEYS.includes(outcome)) return fail('Pick a reproduction outcome.');

  const existing = await readVerdict(issueKey);
  if (existing.error) return existing;
  const verdict = appendOutcome(existing.value, {
    at: new Date().toISOString(),
    outcome,
    actor: context?.accountId ?? null,
  });
  const saved = await setIssueProperty(issueKey, verdict, VERDICT_PROPERTY);
  if (saved.error) return saved;

  const comment = await addComment(issueKey, buildOutcomeComment(OUTCOME_LABELS[outcome]));
  return { verdict, warnings: comment.error ? [comment.error] : [] };
}

/**
 * invoke('loadDemoHistory'): 프로젝트 페이지의 "데모 이력 불러오기".
 * 가상 과거 티켓을 만들고(이미 있으면 건너뜀), 해결된 것은 원인·조치 코멘트와 함께 완료 처리합니다.
 */
export async function loadDemoHistory({ context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  return runLoadDemoHistory({
    projectKey: project.key,
    cloudId: context?.cloudId,
    projectId: project.id,
    accountId: context?.accountId,
  });
}
