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

/** 줄을 바꾸는 ADF 블록. 평문으로 바꿀 때 뒤에 줄바꿈을 붙입니다. */
const LINE_BLOCKS = ['paragraph', 'listItem', 'codeBlock', 'tableRow', 'blockquote'];

/** 로그 머리줄이 제목으로 바뀐 것: "key=value" 로 시작 */
const HEADER_HEADING = /^\s*[A-Za-z_][\w-]*=/;

/**
 * ADF 를 평문으로 바꿉니다. 단락·코드 블록은 줄바꿈으로, 단락 안 줄바꿈(Shift+Enter)도 줄바꿈으로 둡니다.
 * 제목은 "# " 를 붙여 되돌립니다: Jira 편집기는 "# key=value" 로 시작하는 줄을 붙여 넣으면 제목으로 바꾸므로,
 * 그래야 로그 머리줄이 머리줄로 남습니다.
 */
export function adfToText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const inner = (node.content ?? []).map(adfToText).join('');
  // key=value 로 시작하는 제목만 머리줄로 되돌립니다. 다른 제목(코멘트의 소제목 등)은 글 그대로 둡니다.
  if (node.type === 'heading') return HEADER_HEADING.test(inner) ? `# ${inner}\n` : `${inner}\n`;
  return LINE_BLOCKS.includes(node.type) ? `${inner}\n` : inner;
}
