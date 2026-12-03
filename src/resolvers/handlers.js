import { analyzeLog as runAnalysis } from '../analysis';
import { buildEvidenceComment, buildOutcomeComment, buildTicketDraft, PRIORITY_ORDER } from '../analysis/ticket';
import { validateEvidence } from '../analysis/validator';
import { DECISIONS, holdHints, matchDuplicates, mergeJudgement, ruleRecommendation } from '../gate/recommend';
import { appendOutcome, appendRecord, buildRecord, OUTCOMES, reproCount } from '../gate/verdict';
import { SAMPLES } from '../samples';
import {
  addComment,
  createIssue,
  getIssueProperty,
  getSiteUrl,
  issueUrl,
  searchOpenIssuesByLabels,
  setIssueProperty,
  VERDICT_PROPERTY,
} from '../services/jira';
import { judge } from '../services/judge';
import { getTeamContext, PAGE_SIZE } from '../services/teamworkGraph';

/** 이슈 속성 값 한도(32KB) 안에 들도록 원본 로그는 이 길이까지만 저장합니다. */
export const STORED_LOG_CHARS = 12000;
const SUMMARY_MAX = 255;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
const CLOSED_STATUS = /done|closed|resolved|완료|닫힘|해결/i;

const fail = (error) => ({ error });

/** invoke('getSamples'): 내장 샘플 로그 목록 */
export async function getSamples() {
  return { samples: SAMPLES };
}

/** invoke('analyzeLog', { text }): 저장 없이 분석 결과와 티켓 초안만 돌려줍니다. */
export async function analyzeLog({ payload }) {
  const text = payload?.text ?? '';
  if (!text.trim()) return fail('로그를 입력하거나 샘플을 고르세요.');
  const analysis = runAnalysis(text);
  return { analysis, draft: buildTicketDraft(analysis), priorities: PRIORITY_ORDER };
}

/** 패널이 다시 그릴 수 있을 만큼만 남긴 분석 결과 (이슈 속성 저장용) */
export function toStoredAnalysis(analysis, text) {
  return {
    version: 1,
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
    log: text.slice(0, STORED_LOG_CHARS),
    logTruncated: text.length > STORED_LOG_CHARS,
  };
}

/** 서버에서 다시 분석하고 Validator 로 근거 줄을 확인합니다. */
function analyzeAndValidate(text) {
  const analysis = runAnalysis(text);
  const { hits, dropped } = validateEvidence(analysis.hits, text);
  return { analysis: { ...analysis, hits }, dropped };
}

const duplicateLabels = (analysis) => {
  const primary = analysis.hits[0];
  return primary ? [`stage-${primary.stage}`, `rule-${primary.id.toLowerCase()}`] : [];
};

/**
 * 중복 후보 찾기: Teamwork Graph(프로젝트 최근 작업 항목 25건 중 같은 요약 접두어) → 실패하거나 비면 JQL(같은 라벨의 열린 이슈).
 */
async function findDuplicates(analysis, projectKey, twg) {
  if (twg.items?.length) {
    const items = matchDuplicates(analysis, twg.items).filter((i) => !CLOSED_STATUS.test(i.status ?? ''));
    return { source: 'twg', items, note: `Teamwork Graph · 이 프로젝트의 최근 업데이트 ${PAGE_SIZE}건 중` };
  }
  const reason = twg.error ? `Teamwork Graph 를 쓸 수 없어 (${twg.error})` : 'Teamwork Graph 결과가 비어';
  const jql = await searchOpenIssuesByLabels(projectKey, duplicateLabels(analysis));
  if (jql.error) {
    console.warn(`[getDecision] JQL 폴백 실패: ${jql.error}`);
    return { source: null, items: [], note: `${reason} JQL 로 찾으려 했지만 실패했습니다: ${jql.error}` };
  }
  return { source: 'jql', items: jql.items, note: `${reason} JQL(같은 단계·규칙 라벨의 열린 이슈)로 찾았습니다` };
}

/**
 * invoke('getDecision', { text }): 판정 게이트.
 * 규칙 추천 + Teamwork Graph 맥락 + (설정된 경우) Jev 판단을 합쳐 추천 결정을 돌려줍니다. Jira 에 쓰지 않습니다.
 */
export async function getDecision({ payload, context }) {
  const project = context?.extension?.project;
  if (!project?.key) return fail('프로젝트 정보를 찾을 수 없습니다. 프로젝트 페이지에서 실행하세요.');
  const text = payload?.text ?? '';
  if (!text.trim()) return fail('로그를 입력하거나 샘플을 고르세요.');

  const analysis = runAnalysis(text);
  if (analysis.verdict === 'normal') {
    const rule = ruleRecommendation(analysis);
    return {
      gate: {
        recommendation: mergeJudgement(rule, null),
        rule,
        judge: { provider: 'skipped' },
        duplicates: { source: null, items: [], note: null },
        teams: [],
        holdHints: [],
      },
    };
  }

  const twg = await getTeamContext({ cloudId: context?.cloudId, projectId: project.id });
  const duplicates = await findDuplicates(analysis, project.key, twg);
  const teams = twg.teams ?? [];
  const rule = ruleRecommendation(analysis, duplicates.items);
  const judgement = await judge(analysis, { duplicates: duplicates.items, teams });
  const recommendation = mergeJudgement(rule, judgement, {
    threshold: judgement.threshold,
    duplicates: duplicates.items,
    teams,
  });

  return {
    gate: {
      recommendation,
      rule,
      judge: {
        provider: judgement.provider,
        status: judgement.provider === 'none' ? 'off' : judgement.error ? 'error' : 'ok',
        error: judgement.error ?? null,
        model: judgement.model ?? null,
        threshold: judgement.threshold,
        answers: judgement.answers ?? null,
      },
      duplicates,
      teams,
      teamworkGraphError: twg.error ?? null,
      holdHints: holdHints(analysis),
      decisions: DECISIONS,
    },
  };
}

/**
 * invoke('createTicket', { text, summary?, priority?, gate? }):
 * 서버에서 로그를 다시 분석해 이슈를 만들고, 분석 결과와 판정 기록을 이슈 속성에 저장합니다.
 * 화면에서는 요약·우선순위와 판정 정보(기록용)만 받습니다.
 */
export async function createTicket({ payload, context }) {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) return fail('프로젝트 정보를 찾을 수 없습니다. 프로젝트 페이지에서 실행하세요.');

  const text = payload?.text ?? '';
  const { analysis, dropped } = analyzeAndValidate(text);
  const draft = buildTicketDraft(analysis);
  if (!draft) return fail('이 로그에서는 문제를 찾지 못해 티켓을 만들지 않았습니다.');

  const summary = String(payload?.summary ?? '').trim().slice(0, SUMMARY_MAX) || draft.summary;
  const priority = PRIORITY_ORDER.includes(payload?.priority) ? payload.priority : draft.priority;

  const created = await createIssue({
    projectKey,
    summary,
    priority,
    labels: draft.labels,
    description: draft.description,
  });
  if (created.error) return created;

  const warnings = [...created.warnings];
  if (dropped) warnings.push(`Validator 가 로그에 없는 근거 줄 ${dropped}개를 뺐습니다.`);

  const saved = await setIssueProperty(created.key, toStoredAnalysis(analysis, text));
  if (saved.error) warnings.push(`${saved.error}. 패널에는 분석 결과가 보이지 않습니다.`);

  const record = buildRecord({
    decision: 'new',
    gate: payload?.gate,
    ruleDecision: ruleRecommendation(analysis).decision,
    analysis,
    accountId: context?.accountId,
  });
  const verdictSaved = await setIssueProperty(created.key, appendRecord(null, record), VERDICT_PROPERTY);
  if (verdictSaved.error) warnings.push(`판정 기록을 저장하지 못했습니다 (${verdictSaved.error}).`);

  return { ...created, warnings };
}

/**
 * invoke('addEvidence', { text, issueKey, gate? }): "기존 티켓에 근거 추가".
 * 같은 프로젝트의 이슈에만 코멘트를 달고 판정 기록을 덧붙입니다.
 */
export async function addEvidence({ payload, context }) {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) return fail('프로젝트 정보를 찾을 수 없습니다. 프로젝트 페이지에서 실행하세요.');
  const issueKey = String(payload?.issueKey ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(issueKey) || !issueKey.startsWith(`${projectKey}-`)) {
    return fail(`이 프로젝트(${projectKey})의 이슈 키를 골라 주세요.`);
  }

  const { analysis, dropped } = analyzeAndValidate(payload?.text ?? '');
  if (analysis.verdict !== 'issue') return fail('이 로그에서는 문제를 찾지 못해 근거를 추가하지 않았습니다.');

  const existing = await getIssueProperty(issueKey, VERDICT_PROPERTY);
  if (existing.error) return existing;
  const count = reproCount(existing.value) + 1;

  const comment = await addComment(issueKey, buildEvidenceComment(analysis, { reproCount: count }));
  if (comment.error) return comment;

  const warnings = [];
  if (dropped) warnings.push(`Validator 가 로그에 없는 근거 줄 ${dropped}개를 뺐습니다.`);
  const record = buildRecord({
    decision: 'add',
    gate: payload?.gate,
    ruleDecision: ruleRecommendation(analysis).decision,
    analysis,
    accountId: context?.accountId,
  });
  const saved = await setIssueProperty(issueKey, appendRecord(existing.value, record), VERDICT_PROPERTY);
  if (saved.error) warnings.push(`판정 기록을 저장하지 못했습니다 (${saved.error}).`);

  const siteUrl = await getSiteUrl();
  return { key: issueKey, url: issueUrl(siteUrl, issueKey), reproCount: count, warnings };
}

/** invoke('getIssueAnalysis'): 이슈 패널용. 저장된 분석 결과와 판정 기록 (없으면 null) */
export async function getIssueAnalysis({ context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return fail('이슈 컨텍스트를 찾을 수 없습니다.');
  const [analysis, verdict] = await Promise.all([
    getIssueProperty(issueKey),
    getIssueProperty(issueKey, VERDICT_PROPERTY),
  ]);
  if (analysis.error) return analysis;
  return { issueKey, analysis: analysis.value, verdict: verdict.error ? null : verdict.value, outcomes: OUTCOMES };
}

/** invoke('recordOutcome', { outcome }): 이슈 패널에서 재현 결과(Verdict)를 남깁니다. */
export async function recordOutcome({ payload, context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return fail('이슈 컨텍스트를 찾을 수 없습니다.');
  const outcome = payload?.outcome;
  if (!OUTCOMES[outcome]) return fail('재현 결과를 골라 주세요.');

  const existing = await getIssueProperty(issueKey, VERDICT_PROPERTY);
  if (existing.error) return existing;
  const verdict = appendOutcome(existing.value, {
    at: new Date().toISOString(),
    outcome,
    actor: context?.accountId ?? null,
  });
  const saved = await setIssueProperty(issueKey, verdict, VERDICT_PROPERTY);
  if (saved.error) return saved;

  const comment = await addComment(issueKey, buildOutcomeComment(OUTCOMES[outcome]));
  return { verdict, warnings: comment.error ? [comment.error] : [] };
}
