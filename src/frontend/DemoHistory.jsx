import React, { useState } from 'react';
import { Heading, Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * 프로젝트 페이지 맨 위: 데모 이력(가상 과거 티켓) 불러오기와 팀·Confluence 준비 안내.
 * 판정 게이트의 중복 후보·해결 이력·담당 팀 추천이 빈 사이트에서도 보이게 합니다.
 */

/** 담당자를 정한 방식 */
const ASSIGNED_TEXT = {
  team: 'Assigned to members of the teams linked to this project, split by stage.',
  you: 'No linked team members were found, so everything was assigned to you. Link teams first and load again on a fresh site to split the work between members.',
  none: 'Created without assignees.',
};

export const DemoHistory = () => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await invoke('loadDemoHistory');
      if (data.error) setError(data.error);
      else setResult(data);
    } catch (err) {
      setError(`${err.message}. Click again to create only the remaining items.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h3">0. Demo setup (once)</Heading>
      <Text>
        Load demo history creates 11 simulated past tickets in this project. Resolved tickets get a
        cause/action comment and are moved to done, so the decision gate can show duplicate
        candidates, resolution history for the same stage, and an owner team that has fixed this
        before. Clicking twice does not create duplicates.
      </Text>
      <Text>
        To see the owner team recommendation, first create teams in Teams on Atlassian Home (for
        example Display Link Team, Display Firmware Team and Source Platform Team), add members, and
        link them as teams contributing to this project. If you load the history after linking
        teams, the tickets are split between team members. Create the Confluence troubleshooting
        guide yourself and link it to related tickets (see the README).
      </Text>
      <Inline>
        <LoadingButton isLoading={busy} onClick={load}>
          {error ? 'Try again' : 'Load demo history'}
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
              ? `Created ${result.created.length} demo history ticket(s) (${result.existing} already existed)`
              : `All ${result.total} demo history tickets already exist`
          }
        >
          {result.assignedBy && <Text>{ASSIGNED_TEXT[result.assignedBy]}</Text>}
          {result.resolvedNow > 0 && (
            <Text>Moved {result.resolvedNow} resolved ticket(s) to done.</Text>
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
