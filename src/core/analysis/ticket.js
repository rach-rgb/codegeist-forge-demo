import { HEADER_LABELS } from '../constant/headers';
import { CAPTURE_LABELS } from '../constant/stages';
import { STATUS_TEXT } from '../constant/stages';
import { deriveEnrichedAnalysis } from './enriched';
import { adapterKindOf } from './signalTelemetry';

/** 분석 결과로 Jira 티켓 초안(요약, 우선순위, 라벨, ADF 설명)을 만듭니다. 순수 함수입니다. */

/** 이 앱이 만든 티켓 표시. 중복 후보·해결 이력 검색이 이 라벨로 찾습니다. */
const TRACKING_LABEL = 'display-evidence';
export const BASE_LABELS = ['hdmi', TRACKING_LABEL];
const SUMMARY_MAX = 255;
/** 머리줄 키 이름 (모르는 키는 그대로) */
export const headerLabel = (key) => HEADER_LABELS[key] ?? key;
/** 머리줄 값 표시 (어댑터는 id 대신 이름) */
export const headerValue = (key, value) => {
  if (key === 'adapter') return adapterKindOf(value)?.label ?? value;
  if (key === 'capture') return CAPTURE_LABELS[String(value).toLowerCase()] ?? value;
  return value;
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
    .map(([key, value]) => `${headerLabel(key)}: ${headerValue(key, value)}`);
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
/** 이 앱이 만든 사례 티켓의 요약인지 (원인 노드 "[HDMI cause]" 는 아님). 사람별 담당 수를 셀 때 씁니다. */
export const isCaseSummary = (summary) => /^\[HDMI R\d+\]/.test(String(summary ?? ''));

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

function buildLabels(analysis) {
  const labels = [...BASE_LABELS];
  const primary = analysis.hits[0];
  if (primary) labels.push(`stage-${primary.stage}`);
  analysis.hits.forEach((hit) => labels.push(`rule-${hit.id.toLowerCase()}`));
  return [...new Set(labels)];
}

/** 대역폭·케이블 판정 줄. 화면의 대역폭 절과 같은 문장입니다. */
function linkAssessmentLines({ bandwidth, topology }) {
  const lines = [];
  if (bandwidth) {
    lines.push(bandwidth.verdictHeadline);
    if (bandwidth.actionAdvice) lines.push(`Recommendation: ${bandwidth.actionAdvice}`);
    lines.push(`Sink capability: ${bandwidth.sinkSpec.label}`);
  }
  if (topology?.cable) lines.push(`Cable: ${topology.cable.badge} · ${topology.cable.summary}`);
  return lines;
}

/**
 * Jira 설명(ADF).
 * @param analysis analyzeAndValidate 결과
 * @param {string} logText 원본 로그. 대역폭·케이블 판정과 재현 레시피를 이 로그로 계산합니다.
 */
function buildDescription(analysis, logText = '') {
  const enriched = deriveEnrichedAnalysis(analysis, logText);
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

  const link = linkAssessmentLines(enriched);
  if (link.length) {
    content.push(heading('Bandwidth and cable assessment'));
    content.push(bulletList(link));
  }

  const env = environmentLines(analysis.header);
  if (env.length) {
    content.push(heading('Environment'));
    content.push(bulletList(env));
  }

  const repro = [...new Set(analysis.hits.flatMap((hit) => hit.repro ?? []))];
  if (repro.length) {
    content.push(heading('Suggested reproduction'));
    content.push(bulletList(repro));
  }

  if (enriched.reproRecipe?.lines?.length) {
    content.push(heading('Lab reproduction recipe'));
    content.push(codeBlock(enriched.reproRecipe.lines.join('\n')));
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

/**
 * 티켓 초안. 이슈가 아니면 null.
 * @param {string} logText 분석한 원본 로그 (설명의 대역폭 판정·재현 레시피용)
 */
export function buildTicketDraft(analysis, logText = '') {
  if (analysis.verdict !== 'issue') return null;
  return {
    summary: buildSummary(analysis),
    priority: analysis.hits[0].priority,
    labels: buildLabels(analysis),
    description: buildDescription(analysis, logText),
  };
}

/**
 * 기존 티켓에 다는 "근거 추가" 코멘트(ADF). 같은 증상이 다시 나왔다는 사실, 근거 줄,
 * 그리고 새 티켓 본문과 같은 대역폭·케이블 판정 줄을 담습니다.
 * @param {{ reproCount?: number, logText?: string }} options logText 는 판정 계산에 쓰는 원본 로그
 */
export function buildEvidenceComment(analysis, { reproCount = null, logText = '' } = {}) {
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
  const link = linkAssessmentLines(deriveEnrichedAnalysis(analysis, logText));
  if (link.length) {
    content.push(paragraph(text('Bandwidth and cable assessment', [{ type: 'strong' }])));
    content.push(bulletList(link));
  }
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
