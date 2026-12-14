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
import { CollectChecklist } from './CollectChecklist';
import { ErrorMessage } from './ErrorMessage';
import { GateFlow } from './GateFlow';
import { GateGuide } from './GateGuide';
import { INVOKE } from '../core/constant/invoke';
import { buildGateGuide } from '../core/gate/guide';

/**
 * 판정 게이트 카드: 추천 결정(규칙 기준)을 보여주고
 * 사람이 결정을 확인·변경한 뒤 실행합니다. 새 티켓은 TicketPreview 가, 근거 추가는 이 카드가 씁니다.
 */

const AddEvidence = ({ text, gate, onDone, onGateChanged }) => {
  const options = (gate.duplicates?.items ?? []).map((d) => ({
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
    return <Text>There is no open ticket to add to. Open a new ticket instead.</Text>;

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
      <Text>Adds your log to the ticket as a comment and counts this as another report.</Text>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!target} onClick={run}>
          {error ? 'Try again' : 'Add to existing ticket'}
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
  children,
}) => {
  const rec = gate.recommendation;
  const canAdd = (gate.duplicates?.items ?? []).length > 0;
  const options = ['new', 'add', 'hold']
    .filter((key) => key !== 'add' || canAdd)
    .map((key) => ({
      label: `${gate.decisions[key]}${key === rec.decision ? ' (recommended)' : ''}`,
      value: key,
    }));

  return (
    <Stack space="space.150">
      <Heading as="h3">3. Next step</Heading>
      <Tabs id="gate-tabs">
        <TabList>
          <Tab>What to do</Tab>
          <Tab>How we decided</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.150">
            <GateGuide guide={buildGateGuide(gate)} />
            <Stack space="space.050">
              <Text weight="bold">Decision</Text>
              <Select
                inputId="gate-decision"
                options={options}
                value={options.find((o) => o.value === decision)}
                onChange={(option) => onDecisionChange(option.value)}
              />
            </Stack>
            {decision === 'add' && canAdd && (
              <AddEvidence
                text={text}
                gate={gate}
                onDone={onEvidenceAdded}
                onGateChanged={onGateChanged}
              />
            )}
            {decision === 'hold' && <CollectChecklist items={gate.holdHints} />}
            {children}
          </Stack>
        </TabPanel>
        <TabPanel>
          <GateFlow analysis={analysis} gate={gate} />
        </TabPanel>
      </Tabs>
    </Stack>
  );
};
