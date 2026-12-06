import { VERDICT_PROPERTY } from '../core/constant/storage';
import { ruleRecommendation } from '../core/gate/recommend';
import { appendRecord, buildRecord } from '../core/gate/verdict';
import { getIssueProperty, setIssueProperty } from '../services/jira';

/**
 * 판정 기록(이슈 속성 hdmi-verdict)에 결정 하나를 덧붙입니다. 새 티켓과 근거 추가가 같이 씁니다.
 * 규칙 추천은 화면 값을 믿지 않고 서버 분석으로 다시 계산합니다.
 * @param existing 이미 읽은 기록 값 (새 티켓이면 null)
 * @returns {Promise<{ error?: string }>}
 */
export async function recordDecision({
  issueKey,
  decision,
  analysis,
  gate,
  accountId,
  existing = null,
}) {
  const record = buildRecord({
    decision,
    gate,
    ruleDecision: ruleRecommendation(analysis).decision,
    analysis,
    accountId,
  });
  return setIssueProperty(issueKey, appendRecord(existing, record), VERDICT_PROPERTY);
}

/** 판정 기록 읽기. 없으면 value 가 null 입니다. */
export const readVerdict = (issueKey) => getIssueProperty(issueKey, VERDICT_PROPERTY);
