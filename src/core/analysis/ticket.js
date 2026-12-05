import { PRIORITY_ORDER } from './rules';

/** 분석 결과로 Jira 티켓 초안(요약, 우선순위, 라벨, ADF 설명)을 만듭니다. 순수 함수입니다. */

/** 단계 상태 문구 (티켓 본문용) */
export const STATUS_TEXT = {
  ok: 'Passed',
  degraded: 'Passed (degraded)',
  fail: 'Failed',
  skipped: 'Not in log (skipped)',
  missing: 'Not reached',
};

/** 이 앱이 만든 티켓 표시. 진행 트래커(getTrackedCases)가 이 라벨로 찾습니다. */
export const TRACKING_LABEL = 'display-evidence';
export const BASE_LABELS = ['hdmi', TRACKING_LABEL];
/** 이슈 속성 값 한도(32KB) 안에 들도록 원본 로그는 이 길이까지만 저장합니다. 화면의 길이 경고도 이 값을 씁니다. */
export const STORED_LOG_CHARS = 12000;
const SUMMARY_MAX = 255;
/** 머리줄 키 이름 */
export const HEADER_LABELS = {
  source: 'Source',
  gpu: 'GPU',
  sink: 'Sink',
  port: 'Port',
  cable: 'Cable',
  fw: 'Firmware',
  source_fw: 'Source firmware',
  sink_fw: 'Sink firmware',
  symptom: 'Symptom',
};
/** 머리줄 키 이름 (모르는 키는 그대로) */
export const headerLabel = (key) => HEADER_LABELS[key] ?? key;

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
    .map(([key, value]) => `${headerLabel(key)}: ${value}`);
}

function shortMode(mode) {
  const match = String(mode ?? '').match(/^(\d+)x(\d+)@(\d+)/);
  if (!match) return mode ?? null;
  const [, w, h, hz] = match;
  const name = { 3840: '4K', 2560: '1440p', 1920: '1080p', 7680: '8K' }[w];
  return name ? `${name}${hz}` : `${w}x${h}@${hz}`;
}

/**
 * 요약 맨 앞의 규칙 표식. 중복 찾기(요약 접두어)가 이 값으로 같은 규칙의 티켓을 알아봅니다.
 * 예: "[HDMI R4]"
 */
export const summaryTag = (ruleId) => `[HDMI ${ruleId}]`;

/** 요약 끝의 포트·모드 표시 (예: " (HDMI1, 4K120)"). */
export function summarySuffix(analysis) {
  const extras = [analysis.header?.port, shortMode(analysis.requestedMode)].filter(Boolean);
  return extras.length ? ` (${extras.join(', ')})` : '';
}

/** "[HDMI R4] <단계>: <규칙 제목> (포트, 모드)" */
export function buildSummary(analysis) {
  const primary = analysis.hits[0];
  if (!primary) return null;
  const stage = analysis.stages.find((s) => s.id === primary.stage);
  return `${summaryTag(primary.id)} ${stage?.label ?? primary.stage}: ${primary.title}${summarySuffix(analysis)}`.slice(
    0,
    SUMMARY_MAX,
  );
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

  content.push(heading('Symptom'));
  content.push(paragraph(text(analysis.header.symptom ?? 'The log header has no symptom.')));

  content.push(heading('Stage progress'));
  content.push(bulletList(analysis.stages.map((s) => `${s.label}: ${STATUS_TEXT[s.status]}`)));

  content.push(heading('Candidate causes'));
  analysis.hits.forEach((hit) => {
    content.push(
      paragraph(
        text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]),
        text(` · Suggested priority ${hit.priority} · Condition: ${hit.condition}`),
      ),
    );
    content.push(bulletList(hit.causes));
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });

  const env = environmentLines(analysis.header);
  if (env.length) {
    content.push(heading('Environment'));
    content.push(bulletList(env));
  }

  const repro = [...new Set(analysis.hits.flatMap((hit) => hit.repro))];
  if (repro.length) {
    content.push(heading('Suggested reproduction'));
    content.push(bulletList(repro));
  }

  content.push(
    paragraph(
      text(
        'Created by HDMI Log Analyzer. Open the HDMI Analysis panel from the app menu next to the issue title to see the analysis (click it once the first time).',
        [{ type: 'em' }],
      ),
    ),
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
      text('HDMI Log Analyzer: a log with the same symptom came in again', [{ type: 'strong' }]),
      text(reproCount ? ` (evidence #${reproCount} for this issue)` : ''),
    ),
  ];
  if (analysis.header?.symptom)
    content.push(paragraph(text(`Symptom: ${analysis.header.symptom}`)));
  const env = environmentLines(analysis.header);
  if (env.length) content.push(bulletList(env));
  analysis.hits.forEach((hit) => {
    content.push(
      paragraph(
        text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]),
        text(` · ${hit.evidence.length} evidence lines`),
      ),
    );
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });
  if (!primary) content.push(paragraph(text('No rule matched.')));
  return { type: 'doc', version: 1, content };
}

/** 이슈 패널에서 고른 재현 결과를 남기는 짧은 코멘트 */
export function buildOutcomeComment(label) {
  return {
    type: 'doc',
    version: 1,
    content: [paragraph(text('Reproduction outcome: ', [{ type: 'strong' }]), text(label))],
  };
}
