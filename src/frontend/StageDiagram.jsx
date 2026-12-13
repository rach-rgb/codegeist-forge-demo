import React from 'react';
import { Image, Stack, Text } from '@forge/react';
import { buildStageDiagramSvg, toSvgDataUri } from '../core/analysis/diagramSvg';
import { STAGE_LABELS, STAGE_PLAIN_LABELS, STAGE_STATUS } from '../core/constant/stages';

/** Protocol stage state-machine presenter: renders `buildStageDiagramSvg` inside the UI Kit `<Image>`. */

/** Plain-language lines under the diagram. Same wording for every outcome. */
function captionLines({ stages, lastOk, firstFail, labelOf }) {
  const visible = stages.filter((s) => s.status !== STAGE_STATUS.UNOBSERVED);
  // A log type that records no connection step (Windows PC report) must not read as "passed" or "completed".
  if (visible.length === 0) return ['This log type does not show any connection step.'];
  const lines = [`Last step passed: ${lastOk ? labelOf(lastOk) : 'None'}`];
  const stopped = stages.find((s) => s.id === firstFail);
  if (stopped?.status === STAGE_STATUS.FAIL) lines.push(`Failed at: ${labelOf(stopped.id)}`);
  else if (stopped) lines.push(`Not reached: ${labelOf(stopped.id)}`);
  const reduced = stages.filter((s) => s.status === STAGE_STATUS.DEGRADED);
  reduced.forEach((s) => lines.push(`Reduced quality at: ${labelOf(s.id)}`));
  if (!stopped && reduced.length === 0)
    lines.push(
      visible.length === stages.length ? 'All steps completed' : 'All visible steps completed',
    );
  return lines;
}

/** First log line of the rule that explains the failing or reduced step. */
function evidenceLine({ stages, firstFail, hits }) {
  const stage =
    stages.find((s) => s.id === firstFail && s.status === STAGE_STATUS.FAIL) ??
    stages.find((s) => s.status === STAGE_STATUS.DEGRADED);
  const evidence = hits.find((h) => h.stage === stage?.id)?.evidence?.[0];
  return evidence ? `Log line ${evidence.line}: ${evidence.raw}` : null;
}

/** plain: step names without abbreviations, for users who are not engineers. */
export const StageDiagram = ({
  stages = [],
  firstFail = null,
  lastOk = null,
  hits = [],
  plain = false,
}) => {
  if (!Array.isArray(stages) || stages.length === 0) {
    return null;
  }

  const labels = plain ? STAGE_PLAIN_LABELS : STAGE_LABELS;
  const labelOf = (id) => labels[id] ?? id;
  const src = toSvgDataUri(buildStageDiagramSvg(stages, { firstFail, labels }));
  const evidence = evidenceLine({ stages, firstFail, hits });
  return (
    <Stack space="space.075">
      <Image src={src} alt="Connection steps from display detection to picture" />
      {captionLines({ stages, lastOk, firstFail, labelOf }).map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {evidence && <Text size="small">{evidence}</Text>}
    </Stack>
  );
};
