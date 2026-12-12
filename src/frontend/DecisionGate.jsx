import React, { useState } from 'react';
import {
  Heading,
  Inline,
  Link,
  LoadingButton,
  SectionMessage,
  Select,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorMessage } from './ErrorMessage';
import { KnownCauses } from './KnownCauses';
import { INVOKE } from '../core/constant/invoke';
import { formatDate } from './format';

/**
 * 판정 게이트 카드: 추천 결정(규칙 기준)을 보여주고
 * 사람이 결정을 확인·변경한 뒤 실행합니다. 새 티켓은 TicketPreview 가, 근거 추가는 이 카드가 씁니다.
 */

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
      <Text>{`No resolved tickets for this stage${history.note ? ` (${history.note})` : ''}. Use "Load demo history" at the bottom of this page to create simulated history.`}</Text>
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

const AddEvidence = ({ text, gate, onDone, onGateChanged }) => {
  const options = gate.duplicates.items.map((d) => ({
    label: `${d.key} ${d.summary}`,
    value: d.key,
  }));
  const [pickedKey, setPickedKey] = useState(null);
  const target =
    options.find((o) => o.value === pickedKey) ??
    options.find((o) => o.value === gate.recommendation.duplicateKey) ??
    options[0] ??
    null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!options.length)
    return <Text>There is no open ticket to add evidence to. Pick a new ticket instead.</Text>;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke(INVOKE.ADD_EVIDENCE, {
        text,
        issueKey: target?.value,
        // The server re-runs the gate; adding evidence against its recommendation is an override.
        override: gate.recommendation.decision !== 'add',
      });
      if (result.gate) onGateChanged(result.gate);
      if (result.error) setError(result.error);
      else onDone(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Select
        inputId="evidence-target"
        options={options}
        value={target}
        onChange={(opt) => setPickedKey(opt?.value ?? null)}
      />
      <Text>
        Adds a comment with the evidence lines to the target ticket and increases its reproduction
        count by one.
      </Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!target} onClick={run}>
          {error ? 'Try again' : 'Add evidence to existing ticket'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export const DecisionGate = ({
  text,
  gate,
  decision,
  onDecisionChange,
  onEvidenceAdded,
  onGateChanged,
}) => {
  const rec = gate.recommendation;
  const options = ['new', 'add', 'hold'].map((key) => ({
    label: `${gate.decisions[key]}${key === rec.decision ? ' (recommended)' : ''}`,
    value: key,
  }));

  return (
    <Stack space="space.150">
      <Heading as="h3">3. Decision gate</Heading>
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
      <Stack space="space.050">
        <Text weight="bold">Decision</Text>
        <Select
          inputId="gate-decision"
          options={options}
          value={options.find((o) => o.value === decision)}
          onChange={(option) => onDecisionChange(option.value)}
        />
      </Stack>
      {decision === 'add' && (
        <AddEvidence
          text={text}
          gate={gate}
          onDone={onEvidenceAdded}
          onGateChanged={onGateChanged}
        />
      )}
      {decision === 'hold' && (
        <Stack space="space.050">
          <Text>Nothing is written to Jira. Logs still needed:</Text>
          {gate.holdHints.map((hint) => (
            <Text key={hint}>· {hint}</Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
};
