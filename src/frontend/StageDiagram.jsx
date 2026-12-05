import React from 'react';
import { Image, Stack, Text } from '@forge/react';
import { buildStageDiagramSvg, toSvgDataUri } from '../core/analysis/diagramSvg';
import { STAGE_LABELS } from '../core/analysis/stages';

/** Protocol stage state-machine presenter: renders `buildStageDiagramSvg` inside the UI Kit `<Image>`. */

export const StageDiagram = ({ stages = [], firstFail = null, lastOk = null }) => {
  if (!Array.isArray(stages) || stages.length === 0) {
    return null;
  }

  const lastOkLabel = lastOk ? (STAGE_LABELS[lastOk] ?? lastOk) : 'None';
  const firstFailLabel = firstFail ? (STAGE_LABELS[firstFail] ?? firstFail) : null;

  const svg = buildStageDiagramSvg(stages, { firstFail });
  const src = toSvgDataUri(svg);
  return (
    <Stack space="space.075">
      <Image src={src} alt="HDMI protocol state progression" />
      <Text>
        Last passed stage: {lastOkLabel}
        {firstFailLabel
          ? ` · First failure / stop: ${firstFailLabel}`
          : ' · All required stages reached'}
      </Text>
    </Stack>
  );
};
