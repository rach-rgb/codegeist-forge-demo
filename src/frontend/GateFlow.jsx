import React from 'react';
import { Image, Stack, Text } from '@forge/react';
import { buildGateFlow, buildGateFlowSvg } from '../core/gate/gateFlow';
import { toSvgDataUri } from '../core/analysis/diagramSvg';

/** 판정 게이트의 "How we decided" 탭: 결정에 이른 과정을 그림 한 장과 세 줄 설명으로 보여 줍니다. */

export const GateFlow = ({ analysis, gate }) => {
  const flow = buildGateFlow(analysis, gate);
  return (
    <Stack space="space.150">
      <Image
        src={toSvgDataUri(buildGateFlowSvg(flow))}
        alt="From this log to similar tickets, known causes, who fixed them and where the ticket goes"
      />
      {flow.captions.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
    </Stack>
  );
};
