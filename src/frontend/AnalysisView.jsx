import React from 'react';
import { CodeBlock, Heading, Inline, Lozenge, Stack, Text } from '@forge/react';

/** 분석 결과(단계 진행 + 원인 후보)를 그리는 공용 컴포넌트. 프로젝트 페이지와 이슈 패널이 같이 씁니다. */

export const STATUS_VIEW = {
  ok: { appearance: 'success', text: '성공' },
  degraded: { appearance: 'moved', text: '품질 저하' },
  fail: { appearance: 'removed', text: '실패' },
  skipped: { appearance: 'default', text: '건너뜀' },
  missing: { appearance: 'default', text: '도달 못 함' },
};

const PRIORITY_APPEARANCE = { Highest: 'removed', High: 'removed', Medium: 'moved' };

export const StageRow = ({ stages }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    {stages.map((stage, index) => {
      const view = STATUS_VIEW[stage.status] ?? STATUS_VIEW.missing;
      return (
        <Inline key={stage.id} space="space.050" alignBlock="center">
          <Text>{stage.label}</Text>
          <Lozenge appearance={view.appearance} isBold={stage.status === 'fail'}>
            {view.text}
          </Lozenge>
          {index < stages.length - 1 && <Text>→</Text>}
        </Inline>
      );
    })}
  </Inline>
);

export const HitCard = ({ hit }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance={PRIORITY_APPEARANCE[hit.priority] ?? 'default'}>{hit.priority}</Lozenge>
      <Text weight="bold">
        {hit.id} {hit.title}
      </Text>
    </Inline>
    <Text>조건: {hit.condition}</Text>
    <Text>원인 후보: {hit.causes.join(', ')}</Text>
    <CodeBlock
      language="text"
      showLineNumbers={false}
      text={hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')}
    />
  </Stack>
);

export const AnalysisView = ({ analysis }) => (
  <Stack space="space.200">
    <Stack space="space.050">
      <Heading as="h4">단계 진행</Heading>
      <StageRow stages={analysis.stages} />
      <Text>
        인식한 이벤트 {analysis.eventCount}개
        {analysis.unknownLines?.length ? ` · 인식 못 한 줄 ${analysis.unknownLines.length}개` : ''}
      </Text>
    </Stack>
    {analysis.hits.length > 0 && (
      <Stack space="space.150">
        <Heading as="h4">원인 후보 {analysis.hits.length}개</Heading>
        {analysis.hits.map((hit) => (
          <HitCard key={hit.id} hit={hit} />
        ))}
      </Stack>
    )}
  </Stack>
);
