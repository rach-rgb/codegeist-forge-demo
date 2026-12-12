import React from 'react';
import { Link, SectionMessage, Stack, Text } from '@forge/react';
import { KnownCauses } from './KnownCauses';
import { formatDate } from './format';

/** 판정 게이트의 "Details" 탭: 중복 후보, 알려진 원인, 해결 이력, 담당 팀을 모두 보여 줍니다. */

const issueLink = (item) =>
  item.url ? (
    <Link href={item.url} openNewTab>
      {item.key}
    </Link>
  ) : (
    item.key
  );

const DuplicateList = ({ duplicates }) => (
  <Stack space="space.050">
    <Text weight="bold">Open tickets with the same stage and rule: {duplicates.items.length}</Text>
    {duplicates.note && <Text>{duplicates.note}</Text>}
    {duplicates.items.map((item) => (
      <Text key={item.key}>
        {issueLink(item)} {item.summary}
        {item.status ? ` · ${item.status}` : ''}
      </Text>
    ))}
  </Stack>
);

const HistoryList = ({ history }) => {
  if (!history) return null;
  if (!history.items.length) {
    return (
      <Text>{`No resolved tickets for this stage${history.note ? ` (${history.note})` : ''}. Use "Load demo history" at the top to create simulated history.`}</Text>
    );
  }
  return (
    <Stack space="space.050">
      <Text weight="bold">
        Resolution history for this stage: {history.total}
        {history.total > history.items.length ? ` (latest ${history.items.length} shown)` : ''}
      </Text>
      {history.note && <Text>{history.note}</Text>}
      {history.items.map((item) => (
        <Stack key={item.key} space="space.050">
          <Text>
            {issueLink(item)} {item.summary}
            {item.sameRule ? ' · same rule' : ''}
            {item.assignee ? ` · resolved by ${item.assignee.name}` : ''}
            {item.resolvedAt ? ` · ${formatDate(item.resolvedAt)}` : ''}
          </Text>
          {item.note && <Text>Last comment: {item.note}</Text>}
        </Stack>
      ))}
      {history.resolvers.length > 0 && (
        <Text>
          {`Resolved before by: ${history.resolvers
            .map((r) => `${r.name} (${r.count})`)
            .join(', ')}`}
        </Text>
      )}
    </Stack>
  );
};

const TeamList = ({ teams, teamId, assignee }) => {
  const team = teams.find((x) => x.id === teamId) ?? teams[0];
  if (!team) return <Text>No team linked to this project was found.</Text>;
  return (
    <Stack space="space.050">
      <Text weight="bold">
        Recommended owner team: {team.name}
        {team.solved ? ` (members resolved ${team.solved} ticket(s) of this stage)` : ''}
      </Text>
      {assignee && (
        <Text>
          Recommended assignee: {assignee.name}
          {assignee.solved ? ` · resolved ${assignee.solved} of this stage` : ''}
          {typeof assignee.hdmiLoad === 'number'
            ? ` · owns ${assignee.hdmiLoad} HDMI ticket(s)`
            : ''}
        </Text>
      )}
      {(team.members ?? []).map((m) => (
        <Text key={m.accountId ?? m.name}>
          {m.name}
          {m.solved ? ` · resolved ${m.solved} of this stage` : ''}
          {typeof m.hdmiLoad === 'number' ? ` · owns ${m.hdmiLoad} HDMI ticket(s)` : ''}
        </Text>
      ))}
    </Stack>
  );
};

export const GateDetails = ({ gate }) => {
  const rec = gate.recommendation;
  return (
    <Stack space="space.150">
      <SectionMessage
        appearance="information"
        title={`Recommended: ${gate.decisions[rec.decision]}`}
      >
        <Text>{`Why: ${gate.rule.reasons.join(' ')}`}</Text>
      </SectionMessage>
      <DuplicateList duplicates={gate.duplicates} />
      <KnownCauses knownCauses={gate.knownCauses} />
      <HistoryList history={gate.history} />
      {gate.teams.length > 0 ? (
        <TeamList teams={gate.teams} teamId={rec.teamId} assignee={rec.assignee} />
      ) : (
        <Text>
          Owner team: no team linked to this project was found. Create a team in Teams on Atlassian
          Home and link it as a team contributing to this project to get a recommendation based on
          who has resolved this before.
        </Text>
      )}
    </Stack>
  );
};
