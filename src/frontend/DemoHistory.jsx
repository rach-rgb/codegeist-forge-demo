import React, { useState } from 'react';
import { Heading, Link, List, ListItem, SectionMessage, Stack, Text } from '@forge/react';
import { DemoActionButton } from './DemoActionButton';
import { INVOKE } from '../core/constant/invoke';

/**
 * 프로젝트 페이지 맨 위: 데모 이력(가상 과거 티켓) 불러오기.
 * 판정 게이트의 중복 후보·해결 이력·담당 팀 추천이 빈 사이트에서도 보이게 합니다.
 */

/** 담당자를 정한 방식 */
const ASSIGNED_TEXT = {
  team: 'Assigned to members of the teams linked to this project.',
  you: 'No team members were found, so everything was assigned to you.',
  none: 'Created without assignees.',
};

/** onChanged: 데모 티켓을 지웠거나 만든 뒤 부릅니다 (열린 판정 게이트 새로 고침). */
export const DemoHistory = ({ onChanged }) => {
  const [result, setResult] = useState(null);

  return (
    <Stack space="space.100">
      <Heading as="h3">Demo history</Heading>
      <Text>Run this once before you start the scenario below.</Text>
      <List type="unordered">
        <ListItem>
          What it does: creates simulated past tickets in this project. Most are already resolved,
          with the cause and the fix, and each is assigned to a member of the teams linked to the
          project. It also creates tickets for the known causes behind them.
        </ListItem>
        <ListItem>
          Why it is needed: after you analyze a log, the app looks at past tickets to tell you
          whether the problem was already reported, how similar problems were fixed and which team
          to ask. A new project has no past tickets, so those suggestions would be empty.
        </ListItem>
        <ListItem>
          If you run it again, the earlier demo tickets are deleted first and created again.
        </ListItem>
      </List>
      <DemoActionButton
        label="Load demo history"
        action={INVOKE.LOAD_DEMO_HISTORY}
        onResult={setResult}
        onDataChanged={onChanged}
      />
      {result && (
        <SectionMessage
          appearance={result.warnings.length ? 'warning' : 'success'}
          title={`Created ${result.created.length} demo ticket(s)`}
        >
          {result.removed > 0 && <Text>Deleted {result.removed} earlier demo ticket(s).</Text>}
          {result.assignedBy && <Text>{ASSIGNED_TEXT[result.assignedBy]}</Text>}
          {result.resolvedNow > 0 && (
            <Text>Moved {result.resolvedNow} resolved ticket(s) to done.</Text>
          )}
          {result.causes > 0 && (
            <Text>
              Created {result.causes} known cause ticket(s) and linked each ticket with a confirmed
              cause to its cause.
            </Text>
          )}
          {result.created.map((c) => (
            <Text key={c.key}>
              <Link href={c.url} openNewTab>
                {c.key}
              </Link>{' '}
              {c.summary}
              {c.resolved ? ' · resolved' : ' · open'}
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
