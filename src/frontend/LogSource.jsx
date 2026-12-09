import React, { useState } from 'react';
import { Inline, Label, LoadingButton, Select, Stack, Textfield } from '@forge/react';
import { invoke } from '@forge/bridge';
import { SCENARIO_CATALOG } from '../core/analysis/logGenerator';
import { DEFAULT_SEED, RANDOM_LOG, RANDOM_LOG_LABEL } from './constant/logSource';
import { ErrorMessage } from './ErrorMessage';
import { INVOKE } from '../core/constant/invoke';

/** 로그 선택 목록 하나: 내장 샘플과 "랜덤 로그". 시드와 시나리오 입력은 랜덤 로그를 골랐을 때만 보입니다. */

const SCENARIO_OPTIONS = SCENARIO_CATALOG.map((s) => ({ label: s.label, value: s.id }));

const RandomLogControls = ({ onGenerated }) => {
  const [scenarioId, setScenarioId] = useState(SCENARIO_OPTIONS[0].value);
  const [seed, setSeed] = useState(DEFAULT_SEED);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await invoke(INVOKE.GENERATE_SCENARIO_LOG, { scenarioId, seed });
      if (res?.error) setError(res.error);
      else if (res?.text) onGenerated(res.text);
      else setError('No log was generated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="end" shouldWrap>
        <Stack space="space.025">
          <Label labelFor="random-scenario">Problem</Label>
          <Select
            inputId="random-scenario"
            options={SCENARIO_OPTIONS}
            value={SCENARIO_OPTIONS.find((o) => o.value === scenarioId)}
            onChange={(option) => option && setScenarioId(option.value)}
          />
        </Stack>
        <Stack space="space.025">
          <Label labelFor="random-seed">Seed</Label>
          <Textfield
            id="random-seed"
            value={seed}
            maxLength={24}
            onChange={(e) => setSeed(e.target.value)}
          />
        </Stack>
        <LoadingButton isLoading={generating} onClick={generate}>
          Generate log
        </LoadingButton>
      </Inline>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};

export const LogSource = ({ samples, choice, onPickSample, onPickRandom, onGenerated }) => {
  const options = [
    ...samples.map((s) => ({ label: `${s.title} · ${s.kind}`, value: s.id })),
    { label: RANDOM_LOG_LABEL, value: RANDOM_LOG },
  ];
  return (
    <Stack space="space.100">
      <Select
        placeholder="Choose a sample or a random log"
        options={options}
        value={options.find((o) => o.value === choice) ?? null}
        onChange={(option) => {
          if (!option) return;
          if (option.value === RANDOM_LOG) onPickRandom();
          else onPickSample(samples.find((s) => s.id === option.value));
        }}
      />
      {choice === RANDOM_LOG && <RandomLogControls onGenerated={onGenerated} />}
    </Stack>
  );
};
