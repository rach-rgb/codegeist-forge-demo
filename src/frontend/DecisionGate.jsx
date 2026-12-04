import React, { useState } from 'react';
import {
  Heading,
  Inline,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * Decision gate card: shows the recommended decision (rule-based, with confident Jev answers applied when Jev is on).
 * A person confirms or changes it before anything runs. TicketPreview writes new tickets; this card writes added evidence.
 */

const SOURCE_TEXT = { rule: 'rules', jev: 'Jev' };
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '-');

const JevSection = ({ judge }) => {
  if (judge.provider === 'none' || judge.provider === 'skipped') return null; // Jev not configured: no Jev section.
  if (judge.status === 'error') {
    return <Text>No response from Jev ({judge.error}). This decision continues on the rules alone.</Text>;
  }
  const answers = Object.entries(judge.answers ?? {});
  return (
    <Stack space="space.050">
      <Text weight="bold">
        Jev judgement ({judge.model}, confidence threshold {pct(judge.threshold)})
      </Text>
      {answers.map(([name, a]) => (
        <Inline key={name} space="space.100" alignBlock="center">
          <Lozenge appearance={a.confidence >= judge.threshold ? 'success' : 'moved'}>{pct(a.confidence)}</Lozenge>
          <Text>
            {name}: {String(a.value)}
          </Text>
        </Inline>
      ))}
    </Stack>
  );
};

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
      <Text>
        No resolved tickets for this stage{history.note ? ` (${history.note})` : ''}. Use {'"Load demo history"'} at the top
        to create simulated history.
      </Text>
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
            {item.resolvedAt ? ` · ${item.resolvedAt.slice(0, 10)}` : ''}
          </Text>
          {item.note && <Text>Last comment: {item.note}</Text>}
        </Stack>
      ))}
      {history.resolvers.length > 0 && (
        <Text>Resolved before by: {history.resolvers.map((r) => `${r.name} (${r.count})`).join(', ')}</Text>
      )}
    </Stack>
  );
};

const TeamList = ({ teams, teamId }) => {
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  if (!team) return <Text>No team linked to this project was found (Teamwork Graph).</Text>;
  return (
    <Stack space="space.050">
      <Text weight="bold">
        Recommended owner team: {team.name}
        {team.solved ? ` (members resolved ${team.solved} ticket(s) of this stage)` : ''}
      </Text>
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

const NoTeamHint = () => (
  <Text>
    Owner team: no team linked to this project was found in Teamwork Graph. Create a team in Teams on Atlassian Home and link it as
    a team contributing to this project to get a recommendation based on who has resolved this before.
  </Text>
);

/** Gate info sent to the server for the record */
export const gateRecord = (gate) => {
  const team = gate.teams.find((t) => t.id === gate.recommendation.teamId);
  return {
    recommended: gate.recommendation.decision,
    provider: gate.judge.provider === 'jev' && gate.judge.status === 'ok' ? 'jev' : 'none',
    jevModel: gate.judge.model,
    jevAnswers: gate.judge.answers,
    teamName: team?.name ?? null,
  };
};

const AddEvidence = ({ text, gate, onDone }) => {
  const options = gate.duplicates.items.map((d) => ({ label: `${d.key} ${d.summary}`, value: d.key }));
  const initial = options.find((o) => o.value === gate.recommendation.duplicateKey) ?? options[0] ?? null;
  const [target, setTarget] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!options.length) return <Text>There is no open ticket to add evidence to. Pick a new ticket instead.</Text>;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke('addEvidence', { text, issueKey: target?.value, gate: gateRecord(gate) });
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
      <Select inputId="evidence-target" options={options} value={target} onChange={setTarget} />
      <Text>Adds a comment with the evidence lines to the target ticket and increases its reproduction count by one.</Text>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!target} onClick={run}>
          {error ? 'Try again' : 'Add evidence to existing ticket'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export const DecisionGate = ({ text, gate, decision, onDecisionChange, onEvidenceAdded }) => {
  const rec = gate.recommendation;
  const options = ['new', 'add', 'hold'].map((key) => ({
    label: `${gate.decisions[key]}${key === rec.decision ? ' (recommended)' : ''}`,
    value: key,
  }));

  return (
    <Stack space="space.150">
      <Heading as="h3">3. Decision gate</Heading>
      <SectionMessage appearance="information" title={`Recommended: ${gate.decisions[rec.decision]}`}>
        <Text>
          Why: {gate.rule.reasons.join(' ')} · decided by {SOURCE_TEXT[rec.source.decision]}
        </Text>
        {rec.nullHypothesis && (
          <Text>Jev judged that the evidence lines do not sufficiently support the top cause. The log alone may not be enough to decide.</Text>
        )}
        {rec.lowConfidence.length > 0 && (
          <Text>Needs a human call: {rec.lowConfidence.join(', ')} fell below the confidence threshold, so the rule values were used.</Text>
        )}
      </SectionMessage>
      <JevSection judge={gate.judge} />
      <DuplicateList duplicates={gate.duplicates} />
      <HistoryList history={gate.history} />
      {gate.teams.length > 0 ? <TeamList teams={gate.teams} teamId={rec.teamId} /> : <NoTeamHint />}
      <Stack space="space.050">
        <Text weight="bold">Decision</Text>
        <Select
          inputId="gate-decision"
          options={options}
          value={options.find((o) => o.value === decision)}
          onChange={(option) => onDecisionChange(option.value)}
        />
      </Stack>
      {decision === 'add' && <AddEvidence text={text} gate={gate} onDone={onEvidenceAdded} />}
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
