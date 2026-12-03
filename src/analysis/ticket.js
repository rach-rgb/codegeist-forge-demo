import { PRIORITY_ORDER } from './rules';

/** 분석 결과로 Jira 티켓 초안(요약, 우선순위, 라벨, ADF 설명)을 만듭니다. 순수 함수입니다. */

export const STATUS_TEXT = {
  ok: '성공',
  degraded: '성공 (품질 저하)',
  fail: '실패',
  skipped: '없음 (건너뜀)',
  missing: '도달 못 함',
};

export const BASE_LABELS = ['hdmi', 'display-evidence'];
const SUMMARY_MAX = 255;
const HEADER_LABELS = {
  source: '소스',
  gpu: 'GPU',
  sink: '싱크',
  port: '포트',
  cable: '케이블',
  fw: '펌웨어',
  source_fw: '소스 펌웨어',
  sink_fw: '싱크 펌웨어',
};

const text = (value, marks) => ({ type: 'text', text: String(value), ...(marks ? { marks } : {}) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const heading = (value) => ({ type: 'heading', attrs: { level: 3 }, content: [text(value)] });
const bulletList = (items) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(text(item))] })),
});
const codeBlock = (value) => ({
  type: 'codeBlock',
  attrs: { language: 'text' },
  content: [text(value)],
});

/** 머리줄 정보를 "키: 값" 줄로 바꿉니다 (symptom 은 증상 절에서 따로 씁니다). */
export function environmentLines(header = {}) {
  return Object.entries(header)
    .filter(([key]) => key !== 'symptom')
    .map(([key, value]) => `${HEADER_LABELS[key] ?? key}: ${value}`);
}

function shortMode(mode) {
  const match = String(mode ?? '').match(/^(\d+)x(\d+)@(\d+)/);
  if (!match) return mode ?? null;
  const [, w, h, hz] = match;
  const name = { 3840: '4K', 2560: '1440p', 1920: '1080p', 7680: '8K' }[w];
  return name ? `${name}${hz}` : `${w}x${h}@${hz}`;
}

export function buildSummary(analysis) {
  const primary = analysis.hits[0];
  if (!primary) return null;
  const stage = analysis.stages.find((s) => s.id === primary.stage);
  const extras = [analysis.header.port, shortMode(analysis.requestedMode)].filter(Boolean);
  const suffix = extras.length ? ` (${extras.join(', ')})` : '';
  return `[HDMI] ${stage?.label ?? primary.stage}: ${primary.title}${suffix}`.slice(0, SUMMARY_MAX);
}

export function buildLabels(analysis) {
  const labels = [...BASE_LABELS];
  const primary = analysis.hits[0];
  if (primary) labels.push(`stage-${primary.stage}`);
  analysis.hits.forEach((hit) => labels.push(`rule-${hit.id.toLowerCase()}`));
  return [...new Set(labels)];
}

export function buildDescription(analysis) {
  const content = [];

  content.push(heading('증상'));
  content.push(paragraph(text(analysis.header.symptom ?? '로그 머리줄에 symptom 이 없습니다.')));

  content.push(heading('단계 진행'));
  content.push(
    bulletList(analysis.stages.map((s) => `${s.label}: ${STATUS_TEXT[s.status] ?? s.status}`))
  );

  content.push(heading('원인 후보'));
  analysis.hits.forEach((hit) => {
    content.push(
      paragraph(
        text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]),
        text(` · 제안 우선순위 ${hit.priority} · 조건: ${hit.condition}`)
      )
    );
    content.push(bulletList(hit.causes));
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });

  const env = environmentLines(analysis.header);
  if (env.length) {
    content.push(heading('환경'));
    content.push(bulletList(env));
  }

  const repro = [...new Set(analysis.hits.flatMap((hit) => hit.repro))];
  if (repro.length) {
    content.push(heading('재현 제안'));
    content.push(bulletList(repro));
  }

  content.push(
    paragraph(
      text('HDMI Log Analyzer 가 만든 티켓입니다. 분석 결과는 제목 옆 앱 메뉴의 HDMI Analysis 패널에서 볼 수 있습니다 (처음 한 번 눌러 열기).', [
        { type: 'em' },
      ])
    )
  );

  return { type: 'doc', version: 1, content };
}

/** 티켓 초안. 이슈가 아니면 null. */
export function buildTicketDraft(analysis) {
  if (analysis.verdict !== 'issue') return null;
  return {
    summary: buildSummary(analysis),
    priority: analysis.hits[0].priority,
    labels: buildLabels(analysis),
    description: buildDescription(analysis),
  };
}

export { PRIORITY_ORDER };

/**
 * 기존 티켓에 다는 "근거 추가" 코멘트(ADF). 같은 증상이 다시 나왔다는 사실과 근거 줄만 담습니다.
 */
export function buildEvidenceComment(analysis, { reproCount = null } = {}) {
  const primary = analysis.hits[0];
  const content = [
    paragraph(
      text('HDMI Log Analyzer: 같은 증상의 로그가 다시 들어왔습니다', [{ type: 'strong' }]),
      text(reproCount ? ` (이 이슈의 근거 ${reproCount}번째)` : '')
    ),
  ];
  if (analysis.header?.symptom) content.push(paragraph(text(`증상: ${analysis.header.symptom}`)));
  const env = environmentLines(analysis.header);
  if (env.length) content.push(bulletList(env));
  analysis.hits.forEach((hit) => {
    content.push(paragraph(text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]), text(` · 근거 ${hit.evidence.length}줄`)));
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });
  if (!primary) content.push(paragraph(text('걸린 규칙이 없습니다.')));
  return { type: 'doc', version: 1, content };
}

/** 이슈 패널에서 고른 재현 결과를 남기는 짧은 코멘트 */
export function buildOutcomeComment(label) {
  return { type: 'doc', version: 1, content: [paragraph(text('재현 결과: ', [{ type: 'strong' }]), text(label))] };
}
