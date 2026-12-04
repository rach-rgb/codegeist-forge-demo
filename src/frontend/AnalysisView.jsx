import React from 'react';
import { CodeBlock, Heading, Inline, Lozenge, Stack, Text } from '@forge/react';

/**
 * 분석 결과(단계 진행 + 원인 후보)를 그리는 공용 컴포넌트. 프로젝트 페이지와 이슈 패널이 같이 씁니다.
 * t 는 useI18n() 의 번역 함수입니다.
 */

export const STATUS_APPEARANCE = {
  ok: 'success',
  degraded: 'moved',
  fail: 'removed',
  skipped: 'default',
  missing: 'default',
};

const PRIORITY_APPEARANCE = { Highest: 'removed', High: 'removed', Medium: 'moved' };

export const StageRow = ({ stages, t }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    {stages.map((stage, index) => {
      const status = STATUS_APPEARANCE[stage.status] ? stage.status : 'missing';
      return (
        <Inline key={stage.id} space="space.050" alignBlock="center">
          <Text>{stage.label}</Text>
          <Lozenge appearance={STATUS_APPEARANCE[status]} isBold={status === 'fail'}>
            {t(`statusShort.${status}`)}
          </Lozenge>
          {index < stages.length - 1 && <Text>→</Text>}
        </Inline>
      );
    })}
  </Inline>
);

export const HitCard = ({ hit, t }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance={PRIORITY_APPEARANCE[hit.priority] ?? 'default'}>{hit.priority}</Lozenge>
      <Text weight="bold">
        {hit.id} {hit.title}
      </Text>
    </Inline>
    <Text>{t('ui.analysis.condition', { condition: hit.condition })}</Text>
    <Text>{t('ui.analysis.causes', { causes: hit.causes.join(', ') })}</Text>
    <CodeBlock
      language="text"
      showLineNumbers={false}
      text={hit.evidence.map((e) => `L${e.line}  ${e.raw}`).join('\n')}
    />
  </Stack>
);

export const AnalysisView = ({ analysis, t }) => (
  <Stack space="space.200">
    <Stack space="space.050">
      <Heading as="h4">{t('ui.analysis.stages')}</Heading>
      <StageRow stages={analysis.stages} t={t} />
      <Text>
        {t('ui.analysis.eventCount', { count: analysis.eventCount })}
        {analysis.unknownLines?.length
          ? t('ui.analysis.unknownLines', { count: analysis.unknownLines.length })
          : ''}
      </Text>
      {analysis.validation?.checked > 0 && (
        <Text>
          {t('ui.analysis.validation', {
            verified: analysis.validation.verified,
            checked: analysis.validation.checked,
          })}
          {analysis.validation.dropped.length
            ? t('ui.analysis.validationDropped', { count: analysis.validation.dropped.length })
            : ''}
        </Text>
      )}
    </Stack>
    {analysis.hits.length > 0 && (
      <Stack space="space.150">
        <Heading as="h4">{t('ui.analysis.hits', { count: analysis.hits.length })}</Heading>
        {analysis.hits.map((hit) => (
          <HitCard key={hit.id} hit={hit} t={t} />
        ))}
      </Stack>
    )}
  </Stack>
);
