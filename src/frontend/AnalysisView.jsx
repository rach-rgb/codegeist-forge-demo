import React from 'react';
import { CodeBlock, Heading, Inline, Lozenge, Stack, Text } from '@forge/react';

/**
 * 분석 결과(단계 진행 + 원인 후보)를 그리는 공용 컴포넌트. 프로젝트 페이지와 이슈 패널이 같이 씁니다.
 */

export const STATUS_VIEW = {
  ok: { appearance: 'success', text: 'Passed' },
  degraded: { appearance: 'moved', text: 'Degraded' },
  fail: { appearance: 'removed', text: 'Failed' },
  skipped: { appearance: 'default', text: 'Skipped' },
  missing: { appearance: 'default', text: 'Not reached' },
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
    <Text>Condition: {hit.condition}</Text>
    <Text>Candidate causes: {hit.causes.join(', ')}</Text>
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
      <Heading as="h4">Stage progress</Heading>
      <StageRow stages={analysis.stages} />
      <Text>
        {analysis.eventCount} recognized event(s)
        {analysis.unknownLines?.length
          ? ` · ${analysis.unknownLines.length} unrecognized line(s)`
          : ''}
      </Text>
      {analysis.validation?.checked > 0 && (
        <Text>
          Checked {analysis.validation.verified} of {analysis.validation.checked} evidence lines
          against the original log
          {analysis.validation.dropped.length
            ? ` · removed ${analysis.validation.dropped.length} lines not found in the log`
            : ''}
        </Text>
      )}
    </Stack>
    {analysis.hits.length > 0 && (
      <Stack space="space.150">
        <Heading as="h4">Candidate causes ({analysis.hits.length})</Heading>
        {analysis.hits.map((hit) => (
          <HitCard key={hit.id} hit={hit} />
        ))}
      </Stack>
    )}
  </Stack>
);
