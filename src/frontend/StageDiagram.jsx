import React from 'react';
import { Image, Stack, Text } from '@forge/react';
import { buildStageDiagramSvg, toSvgDataUri } from '../core/analysis/diagramSvg';
import { shortLogLine } from '../core/analysis/enriched';
import {
  STAGE_LABELS,
  STAGE_PLAIN_LABELS,
  STAGE_STATUS,
  STATUS_TEXT,
} from '../core/constant/stages';

/** Protocol stage state-machine presenter: renders `buildStageDiagramSvg` inside the UI Kit `<Image>`. */

/** The same states the picture shows, for screen readers. */
const altText = (stages, labelOf) =>
  `Connection steps: ${stages.map((s) => `${labelOf(s.id)} ${STATUS_TEXT[s.status]}`).join(', ')}`;

/** First log line of the rule that explains the failing or reduced step. */
function evidenceLine({ stages, firstFail, hits }) {
  const stage =
    stages.find((s) => s.id === firstFail && s.status === STAGE_STATUS.FAIL) ??
    stages.find((s) => s.status === STAGE_STATUS.DEGRADED);
  const evidence = hits.find((h) => h.stage === stage?.id)?.evidence?.[0];
  return evidence ? `Log line ${evidence.line}: ${shortLogLine(evidence.raw)}` : null;
}

/** plain: step names without abbreviations, for users who are not engineers. */
export const StageDiagram = ({ stages = [], firstFail = null, hits = [], plain = false }) => {
  if (!Array.isArray(stages) || stages.length === 0) {
    return null;
  }

  const labels = plain ? STAGE_PLAIN_LABELS : STAGE_LABELS;
  const labelOf = (id) => labels[id] ?? id;
  const src = toSvgDataUri(buildStageDiagramSvg(stages, { firstFail, labels }));
  const evidence = evidenceLine({ stages, firstFail, hits });
  // A log type that records no connection step (Windows PC report) must not read as passed.
  const noSteps = stages.every((s) => s.status === STAGE_STATUS.UNOBSERVED);
  return (
    <Stack space="space.075">
      <Image src={src} alt={altText(stages, labelOf)} />
      {noSteps && <Text>This log type does not show any connection step.</Text>}
      {evidence && <Text size="small">{evidence}</Text>}
    </Stack>
  );
};
