import React, { useState } from 'react';
import {
  Heading,
  Inline,
  LoadingButton,
  Select,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorMessage } from './ErrorMessage';
import { GateDetails } from './GateDetails';
import { GateFlow } from './GateFlow';
import { GateGuide } from './GateGuide';
import { INVOKE } from '../core/constant/invoke';
import { buildGateGuide } from '../core/gate/guide';

/**
 * 판정 게이트 카드: 추천 결정(규칙 기준)을 보여주고
 * 사람이 결정을 확인·변경한 뒤 실행합니다. 새 티켓은 TicketPreview 가, 근거 추가는 이 카드가 씁니다.
 */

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
  analysis,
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
      <Tabs id="gate-tabs">
        <TabList>
          <Tab>What to do</Tab>
          <Tab>How we decided</Tab>
          <Tab>Details</Tab>
        </TabList>
        <TabPanel>
          <GateGuide guide={buildGateGuide(analysis, gate)} />
        </TabPanel>
        <TabPanel>
          <GateFlow analysis={analysis} gate={gate} />
        </TabPanel>
        <TabPanel>
          <GateDetails gate={gate} />
        </TabPanel>
      </Tabs>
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
