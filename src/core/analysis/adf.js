/** Jira 본문(ADF) 조립 도우미. 순수 함수입니다. 티켓 설명·코멘트·원인 노드가 같이 씁니다. */

export const text = (value, marks) => ({
  type: 'text',
  text: String(value),
  ...(marks ? { marks } : {}),
});
export const strong = (value) => text(value, [{ type: 'strong' }]);
export const em = (value) => text(value, [{ type: 'em' }]);
export const paragraph = (...content) => ({ type: 'paragraph', content });
export const heading = (value) => ({
  type: 'heading',
  attrs: { level: 3 },
  content: [text(value)],
});
export const bulletList = (items) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(text(item))] })),
});
export const codeBlock = (value) => ({
  type: 'codeBlock',
  attrs: { language: 'text' },
  content: [text(value)],
});
export const doc = (content) => ({ type: 'doc', version: 1, content });
