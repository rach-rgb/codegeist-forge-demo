import { analyzeLog as runAnalysis } from '../analysis';
import { buildTicketDraft, PRIORITY_ORDER } from '../analysis/ticket';
import { SAMPLES } from '../samples';
import { createIssue, getIssueProperty, setIssueProperty } from '../services/jira';

/** 이슈 속성 값 한도(32KB) 안에 들도록 원본 로그는 이 길이까지만 저장합니다. */
export const STORED_LOG_CHARS = 12000;
const SUMMARY_MAX = 255;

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

/**
 * invoke('createTicket', { text, summary?, priority? }):
 * 서버에서 로그를 다시 분석해 이슈를 만들고 분석 결과를 이슈 속성에 저장합니다.
 * 화면에서 고친 요약·우선순위만 받아 씁니다.
 */
export async function createTicket({ payload, context }) {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) return fail('프로젝트 정보를 찾을 수 없습니다. 프로젝트 페이지에서 실행하세요.');

  const text = payload?.text ?? '';
  const analysis = runAnalysis(text);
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

  const saved = await setIssueProperty(created.key, toStoredAnalysis(analysis, text));
  const warnings = [...created.warnings];
  if (saved.error) warnings.push(`${saved.error}. 패널에는 분석 결과가 보이지 않습니다.`);

  return { ...created, warnings };
}

/** invoke('getIssueAnalysis'): 이슈 패널용. 저장된 분석 결과가 없으면 { analysis: null } */
export async function getIssueAnalysis({ context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return fail('이슈 컨텍스트를 찾을 수 없습니다.');
  const result = await getIssueProperty(issueKey);
  if (result.error) return result;
  return { issueKey, analysis: result.value };
}
