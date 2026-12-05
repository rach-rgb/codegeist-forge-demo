import React, { useState } from 'react';
import { Heading, Link, SectionMessage, Stack, Text } from '@forge/react';
import { DemoActionButton } from './DemoActionButton';

/** 처음 온 사람을 위한 원클릭 데모: 기본 샘플로 판정 게이트 없이 티켓을 만듭니다. */
export const QuickDemo = () => {
  const [created, setCreated] = useState(null);

  return (
    <Stack space="space.100">
      <Heading as="h3">Quick start</Heading>
      <Text>Create one ticket from a sample log.</Text>
      <DemoActionButton
        label="Create demo ticket"
        appearance="primary"
        action="createDemoIssue"
        onResult={setCreated}
      />
      {created && (
        <SectionMessage
          appearance={created.warnings.length ? 'warning' : 'success'}
          title="Demo ticket created"
        >
          <Text>
            <Link href={created.url} openNewTab>
              {created.key}
            </Link>{' '}
            was created from &quot;{created.sample.title}&quot;. Open it and choose &quot;HDMI
            Analysis&quot; in the app menu next to the title to see the result.
          </Text>
          {created.removed > 0 && <Text>Deleted {created.removed} earlier demo ticket(s).</Text>}
          {created.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
};
