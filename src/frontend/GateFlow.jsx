import React from 'react';
import { Image, Link, SectionMessage, Stack, Text } from '@forge/react';
import { GateProblems } from './GateProblems';
import { buildGateFlow, buildGateFlowSvg } from '../core/gate/gateFlow';
import { toSvgDataUri } from '../core/analysis/diagramSvg';

/**
 * 판정 게이트의 "How we decided" 탭: 결정에 이른 과정을 그림 한 장과 짧은 설명으로 보여 주고,
 * 그 근거가 된 티켓을 링크로 남깁니다.
 */

const TicketLine = ({ item }) => (
  <Text>
    {item.url ? (
      <Link href={item.url} openNewTab>
        {item.key}
      </Link>
    ) : (
      item.key
    )}
    {item.text ? ` ${item.text}` : ''}
  </Text>
);

export const GateFlow = ({ analysis, gate }) => {
  const flow = buildGateFlow(analysis, gate);
  return (
    <Stack space="space.150">
      <GateProblems problems={flow.problems} />
      {flow.headline && (
        <SectionMessage appearance="information" title={flow.headline}>
          {flow.detail && <Text>{flow.detail}</Text>}
          {flow.reason && <Text>{`Why: ${flow.reason}`}</Text>}
        </SectionMessage>
      )}
      <Image
        src={toSvgDataUri(buildGateFlowSvg(flow))}
        alt="From this log to similar tickets, known causes, who fixed them and where the ticket goes"
      />
      {flow.evidence.map((group) => (
        <Stack key={group.title} space="space.050">
          <Text weight="bold">{group.title}</Text>
          {group.items.map((item) => (
            <TicketLine key={item.key} item={item} />
          ))}
        </Stack>
      ))}
    </Stack>
  );
};
