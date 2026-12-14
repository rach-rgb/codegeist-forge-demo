import { pickIssueLog } from '../core/analysis/issueLog';
import { ISSUE_TEXT } from '../core/constant/jira';
import { getIssueTexts } from '../services/jira';

/**
 * 이슈 설명·최근 코멘트에 붙여 넣은 로그나 EDID 를 찾습니다. 최근 코멘트부터 보고 설명은 마지막에 봅니다.
 * @returns {Promise<{ found: ({ text, events } | { edidHex }) & { where } | null } | { error }>}
 */
export async function findIssueLog(issueKey) {
  const texts = await getIssueTexts(issueKey);
  if (texts.error) return texts;
  const found = pickIssueLog([
    ...texts.comments.map((text) => ({ text, where: ISSUE_TEXT.COMMENT })),
    { text: texts.description, where: ISSUE_TEXT.DESCRIPTION },
  ]);
  return { found };
}
