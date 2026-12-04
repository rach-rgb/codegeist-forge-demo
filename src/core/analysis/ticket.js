import { t } from '../../i18n';
import { PRIORITY_ORDER } from './rules';

/** 분석 결과로 Jira 티켓 초안(요약, 우선순위, 라벨, ADF 설명)을 만듭니다. 순수 함수입니다. */

/** 단계 상태 문구 (티켓 본문용, 현재 요청 언어) */
export const statusText = (status) => t(`status.${status}`);

export const BASE_LABELS = ['hdmi', 'display-evidence'];
const SUMMARY_MAX = 255;
const HEADER_KEYS = ['source', 'gpu', 'sink', 'port', 'cable', 'fw', 'source_fw', 'sink_fw'];
/** 머리줄 키 이름 (모르는 키는 그대로) */
export const headerLabel = (key) => (HEADER_KEYS.includes(key) ? t(`header.${key}`) : key);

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
 * 요약 맨 앞의 언어와 무관한 표식. 중복 찾기(요약 접두어)가 이 값으로 같은 규칙의 티켓을 알아봅니다.
 * 예: "[HDMI R4]"
 */
export const summaryTag = (ruleId) => `[HDMI ${ruleId}]`;

/** 요약 끝의 포트·모드 표시 (예: " (HDMI1, 4K120)"). 언어와 무관합니다. */
export function summarySuffix(analysis) {
  const extras = [analysis.header?.port, shortMode(analysis.requestedMode)].filter(Boolean);
  return extras.length ? ` (${extras.join(', ')})` : '';
}

/** "[HDMI R4] <단계>: <규칙 제목> (포트, 모드)" — 단계·제목만 요청 언어를 따릅니다. */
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

  content.push(heading(t('ticket.h.symptom')));
  content.push(paragraph(text(analysis.header.symptom ?? t('ticket.noSymptom'))));

  content.push(heading(t('ticket.h.stages')));
  content.push(bulletList(analysis.stages.map((s) => `${s.label}: ${statusText(s.status)}`)));

  content.push(heading(t('ticket.h.causes')));
  analysis.hits.forEach((hit) => {
    content.push(
      paragraph(
        text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]),
        text(t('ticket.hitMeta', { priority: hit.priority, condition: hit.condition })),
      ),
    );
    content.push(bulletList(hit.causes));
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });

  const env = environmentLines(analysis.header);
  if (env.length) {
    content.push(heading(t('ticket.h.env')));
    content.push(bulletList(env));
  }

  const repro = [...new Set(analysis.hits.flatMap((hit) => hit.repro))];
  if (repro.length) {
    content.push(heading(t('ticket.h.repro')));
    content.push(bulletList(repro));
  }

  content.push(paragraph(text(t('ticket.footer'), [{ type: 'em' }])));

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
      text(t('comment.evidence.title'), [{ type: 'strong' }]),
      text(reproCount ? t('comment.evidence.count', { count: reproCount }) : ''),
    ),
  ];
  if (analysis.header?.symptom)
    content.push(paragraph(text(t('comment.symptom', { symptom: analysis.header.symptom }))));
  const env = environmentLines(analysis.header);
  if (env.length) content.push(bulletList(env));
  analysis.hits.forEach((hit) => {
    content.push(
      paragraph(
        text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]),
        text(t('comment.evidenceLines', { count: hit.evidence.length })),
      ),
    );
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });
  if (!primary) content.push(paragraph(text(t('comment.noHits'))));
  return { type: 'doc', version: 1, content };
}

/** 이슈 패널에서 고른 재현 결과를 남기는 짧은 코멘트 */
export function buildOutcomeComment(label) {
  return {
    type: 'doc',
    version: 1,
    content: [paragraph(text(t('comment.outcome'), [{ type: 'strong' }]), text(label))],
  };
}
