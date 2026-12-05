import React from 'react';
import { Box, Image, Inline, Lozenge, Stack, Text, xcss } from '@forge/react';
import {
  buildStageDiagramSvg,
  STAGE_LABELS_EN,
  STATUS_PALETTE,
  toSvgDataUri,
} from '../core/analysis/diagramSvg';

/**
 * Protocol stage state-machine presenter.
 * Supports two rendering modes:
 *   - `boxes` (default): Native Forge UI Kit Box + Lozenge cards (zero CSP / Data URI risk)
 *   - `svg`: Renders `buildStageDiagramSvg` inside UI Kit `<Image>` (switch on once spike confirms CSP)
 */

const BOX_STYLES = {
  ok: xcss({
    backgroundColor: 'color.background.success',
    borderColor: 'color.border.success',
    borderWidth: 'border.width',
    borderStyle: 'solid',
    borderRadius: 'border.radius.100',
    padding: 'space.100',
  }),
  degraded: xcss({
    backgroundColor: 'color.background.warning',
    borderColor: 'color.border.warning',
    borderWidth: 'border.width',
    borderStyle: 'solid',
    borderRadius: 'border.radius.100',
    padding: 'space.100',
  }),
  fail: xcss({
    backgroundColor: 'color.background.danger',
    borderColor: 'color.border.danger',
    borderWidth: 'border.width',
    borderStyle: 'solid',
    borderRadius: 'border.radius.100',
    padding: 'space.100',
  }),
  skipped: xcss({
    backgroundColor: 'color.background.neutral',
    borderColor: 'color.border',
    borderWidth: 'border.width',
    borderStyle: 'solid',
    borderRadius: 'border.radius.100',
    padding: 'space.100',
  }),
  missing: xcss({
    backgroundColor: 'color.background.neutral',
    borderColor: 'color.border',
    borderWidth: 'border.width',
    borderStyle: 'solid',
    borderRadius: 'border.radius.100',
    padding: 'space.100',
  }),
};

export const StageDiagram = ({
  stages = [],
  firstFail = null,
  lastOk = null,
  mode = 'boxes',
  svgEncoding = 'utf8',
}) => {
  if (!Array.isArray(stages) || stages.length === 0) {
    return null;
  }

  const lastOkLabel = lastOk ? (STAGE_LABELS_EN[lastOk] ?? lastOk) : 'None';
  const firstFailLabel = firstFail ? (STAGE_LABELS_EN[firstFail] ?? firstFail) : null;

  if (mode === 'svg') {
    const svg = buildStageDiagramSvg(stages, { firstFail });
    const src = toSvgDataUri(svg, svgEncoding);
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
  }

  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {stages.map((stage, index) => {
          const palette = STATUS_PALETTE[stage.status] ?? STATUS_PALETTE.missing;
          const boxStyle = BOX_STYLES[stage.status] ?? BOX_STYLES.missing;
          const label = STAGE_LABELS_EN[stage.id] ?? stage.label ?? stage.id;
          const isBreakPoint = firstFail && stage.id === firstFail && stage.status === 'fail';

          return (
            <Inline key={stage.id} space="space.075" alignBlock="center">
              <Box xcss={boxStyle}>
                <Stack space="space.050" alignInline="center">
                  <Text weight="bold">{label}</Text>
                  <Lozenge
                    appearance={palette.lozenge}
                    isBold={stage.status === 'fail' || isBreakPoint}
                  >
                    {palette.badge}
                  </Lozenge>
                </Stack>
              </Box>
              {index < stages.length - 1 && <Text>→</Text>}
            </Inline>
          );
        })}
      </Inline>
      <Text>
        Last passed stage: {lastOkLabel}
        {firstFailLabel
          ? ` · First failure / stop: ${firstFailLabel}`
          : ' · All required stages reached'}
      </Text>
    </Stack>
  );
};
