import { PRIORITY_ORDER } from './rules';

/** Builds a Jira ticket draft (summary, priority, labels, ADF description) from an analysis. Pure functions. */

export const STATUS_TEXT = {
  ok: 'Passed',
  degraded: 'Passed (degraded)',
  fail: 'Failed',
  skipped: 'Not in log (skipped)',
  missing: 'Not reached',
};

export const BASE_LABELS = ['hdmi', 'display-evidence'];
const SUMMARY_MAX = 255;
const HEADER_LABELS = {
  source: 'Source',
  gpu: 'GPU',
  sink: 'Sink',
  port: 'Port',
  cable: 'Cable',
  fw: 'Firmware',
  source_fw: 'Source firmware',
  sink_fw: 'Sink firmware',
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

/** Turns header info into "Key: value" lines (symptom goes into its own section). */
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

  content.push(heading('Symptom'));
  content.push(paragraph(text(analysis.header.symptom ?? 'The log header has no symptom.')));

  content.push(heading('Stage progress'));
  content.push(
    bulletList(analysis.stages.map((s) => `${s.label}: ${STATUS_TEXT[s.status] ?? s.status}`))
  );

  content.push(heading('Candidate causes'));
  analysis.hits.forEach((hit) => {
    content.push(
      paragraph(
        text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]),
        text(` · Suggested priority ${hit.priority} · Condition: ${hit.condition}`)
      )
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
        [{ type: 'em' }]
      )
    )
  );

  return { type: 'doc', version: 1, content };
}

/** Ticket draft. null when the analysis is not an issue. */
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
 * "Add evidence" comment (ADF) for an existing ticket. Only states that the same symptom came in again, plus the evidence lines.
 */
export function buildEvidenceComment(analysis, { reproCount = null } = {}) {
  const primary = analysis.hits[0];
  const content = [
    paragraph(
      text('HDMI Log Analyzer: a log with the same symptom came in again', [{ type: 'strong' }]),
      text(reproCount ? ` (evidence #${reproCount} for this issue)` : '')
    ),
  ];
  if (analysis.header?.symptom) content.push(paragraph(text(`Symptom: ${analysis.header.symptom}`)));
  const env = environmentLines(analysis.header);
  if (env.length) content.push(bulletList(env));
  analysis.hits.forEach((hit) => {
    content.push(paragraph(text(`${hit.id} ${hit.title}`, [{ type: 'strong' }]), text(` · ${hit.evidence.length} evidence lines`)));
    content.push(codeBlock(hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')));
  });
  if (!primary) content.push(paragraph(text('No rule matched.')));
  return { type: 'doc', version: 1, content };
}

/** Short comment recording the reproduction outcome picked in the issue panel */
export function buildOutcomeComment(label) {
  return { type: 'doc', version: 1, content: [paragraph(text('Reproduction outcome: ', [{ type: 'strong' }]), text(label))] };
}
