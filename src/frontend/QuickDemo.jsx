import React, { useState } from 'react';
import { Heading, Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

/** 처음 온 사람을 위한 원클릭 데모: 기본 샘플로 판정 게이트 없이 티켓을 만듭니다. */
export const QuickDemo = () => {
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [error, setError] = useState(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke('createDemoIssue');
      if (result.error) setError(result.error);
      else setCreated(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h3">Quick start</Heading>
      <Text>
        Create a ticket from the built-in sample log in one click to see what the app writes to
        Jira. The full flow below adds the decision gate (duplicates, resolution history and owner
        team from Teamwork Graph) before anything is written.
      </Text>
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} onClick={create}>
          {error ? 'Try again' : 'Create demo issue (1 click)'}
        </LoadingButton>
      </Inline>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {created && (
        <SectionMessage
          appearance={created.warnings.length ? 'warning' : 'success'}
          title="Demo issue created"
        >
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            from the sample &quot;{created.sample.title}&quot; ({created.sample.kind}). Open it and
            click &quot;HDMI Analysis&quot; once in the app menu next to the title to see the
            analysis panel.
          </Text>
          {created.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
};
