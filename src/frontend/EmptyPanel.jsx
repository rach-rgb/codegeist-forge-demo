import React, { useState } from 'react';
import { Inline, LoadingButton, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorMessage } from './ErrorMessage';
import { INVOKE } from '../core/constant/invoke';

/** 분석이 없는 이슈 패널: 분석이 어디서 오는지 안내하고, 내장 샘플 분석을 이 이슈에 불러올 수 있게 합니다. */
export const EmptyPanel = ({ onLoaded }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke(INVOKE.LOAD_SAMPLE_ANALYSIS);
      if (result.error) setError(result.error);
      else onLoaded(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Text>
        This issue has no analysis yet. Tickets created from the project&apos;s HDMI Log Analyzer
        page show their analysis here.
      </Text>
      <Text>
        To see the panel right away, load the analysis of the built-in sample log into this issue.
        It is marked as simulated and nothing else is written (no comment, no decision record).
      </Text>
      <Inline>
        <LoadingButton isLoading={busy} onClick={load}>
          {error ? 'Try again' : 'Load sample analysis into this issue'}
        </LoadingButton>
      </Inline>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};
