import React, { useState } from 'react';
import { Heading, Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';

/**
 * 프로젝트 페이지 맨 위: 데모 이력(가상 과거 티켓) 불러오기와 팀·Confluence 준비 안내.
 * 판정 게이트의 중복 후보·해결 이력·담당 팀 추천이 빈 사이트에서도 보이게 합니다.
 */

export const DemoHistory = ({ t, call }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await call('loadDemoHistory');
      if (data.error) setError(data.error);
      else setResult(data);
    } catch (err) {
      setError(t('ui.demo.callFailed', { error: err.message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h3">{t('ui.demo.heading')}</Heading>
      <Text>{t('ui.demo.intro')}</Text>
      <Text>{t('ui.demo.teams')}</Text>
      <Inline>
        <LoadingButton isLoading={busy} onClick={load}>
          {error ? t('ui.common.retry') : t('ui.demo.load')}
        </LoadingButton>
      </Inline>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {result && (
        <SectionMessage
          appearance={result.warnings.length ? 'warning' : 'success'}
          title={
            result.created.length
              ? t('ui.demo.created', { count: result.created.length, existing: result.existing })
              : t('ui.demo.allExist', { count: result.total })
          }
        >
          {result.assignedBy && <Text>{t(`ui.demo.assigned.${result.assignedBy}`)}</Text>}
          {result.resolvedNow > 0 && (
            <Text>{t('ui.demo.resolvedNow', { count: result.resolvedNow })}</Text>
          )}
          {result.created.map((c) => (
            <Text key={c.key}>
              <Link href={c.url} openNewTab>
                {c.key}
              </Link>{' '}
              {c.summary}
              {c.resolved ? t('ui.demo.resolved') : t('ui.demo.open')}
            </Text>
          ))}
          {result.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
};
