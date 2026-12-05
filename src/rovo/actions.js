import { analyzeAndValidate } from '../core/analysis';
import { DECISION_LABELS, holdHints, ruleRecommendation } from '../core/gate/recommend';
import { readVerdict } from '../flows/record';
import { runGate } from '../flows/runGate';
import { getIssueProperty } from '../services/jira';

/**
 * Rovo action 핸들러. (payload, context) 를 받고, 둘 다 Jira 에 쓰지 않습니다.
 * - payload: manifest 의 inputs 값(LLM 이 채움) + payload.context (지금 보는 Jira 화면)
 * - 입력값은 권한 판단에 쓰지 않습니다. Jira 호출은 모두 사용자 권한(asUser)입니다.
 */

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

const toCause = ({ id, title, priority, causes, evidence }) => ({
  rule: id,
  title,
  priority,
  causes,
  evidence,
});

/**
 * action analyze-hdmi-log: 로그 분석 + 추천. 프로젝트를 알면 판정 게이트(비슷한 티켓·해결 이력)까지 돌립니다.
 * Teamwork Graph 는 Rovo action 안에서 권한 오류 보고가 있어 cloudId 를 넘기지 않고 건너뜁니다 (JQL 로 찾음).
 */
export async function analyzeHdmiLog(payload = {}) {
  const text = String(payload.log ?? '');
  if (!text.trim()) return { error: 'The log is empty. Ask the user to paste an HDMI log.' };

  const analysis = analyzeAndValidate(text);
  const projectKey = payload.context?.jira?.projectKey;
  const gate = projectKey ? (await runGate({ text, projectKey, analysis })).gate : null;
  const { decision, duplicateKey } = gate?.recommendation ?? ruleRecommendation(analysis);
  return {
    verdict: analysis.verdict,
    lastOkStage: analysis.lastOk,
    firstFailedStage: analysis.firstFail,
    findings: analysis.hits.map(toCause),
    recommendation: DECISION_LABELS[decision],
    similarTicket: duplicateKey,
    projectChecked: projectKey ?? null,
    pastFixes: (gate?.history.items ?? []).map(({ key, summary, note }) => ({
      key,
      summary,
      note,
    })),
    moreLogsNeeded: decision === 'hold' ? holdHints(analysis) : [],
  };
}

/** action get-hdmi-analysis: 이슈에 저장된 분석 결과와 재현 결과. 이슈 키가 없으면 지금 보는 이슈 */
export async function getHdmiAnalysis(payload = {}) {
  const wanted = String(payload.issueKey ?? '')
    .trim()
    .toUpperCase();
  const issueKey = ISSUE_KEY.test(wanted) ? wanted : payload.context?.jira?.issueKey;
  if (!issueKey) return { error: 'No issue key. Ask the user which Jira issue to look at.' };

  const [saved, verdict] = await Promise.all([getIssueProperty(issueKey), readVerdict(issueKey)]);
  if (saved.error) return saved;
  if (!saved.value) return { error: `${issueKey} has no saved HDMI analysis.` };
  return {
    issueKey,
    simulated: Boolean(saved.value.sample),
    verdict: saved.value.verdict,
    lastOkStage: saved.value.lastOk,
    firstFailedStage: saved.value.firstFail,
    findings: saved.value.hits.map(toCause),
    reproductionOutcomes: verdict.value?.outcomes ?? [],
  };
}
