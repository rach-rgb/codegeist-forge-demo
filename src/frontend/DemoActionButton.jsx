import React, { useState } from 'react';
import { Button, Inline, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorMessage } from './ErrorMessage';

/**
 * 데모 값을 채우는 버튼. 누르면 먼저 지워질 데모 티켓 수를 확인하고, 있으면 사용자가 승인한 뒤에만 실행합니다.
 * 실제 삭제는 action 리졸버가 서버에서 합니다.
 */
export const DemoActionButton = ({ label, appearance, action, onResult }) => {
  const [busy, setBusy] = useState(false);
  const [pendingCount, setPendingCount] = useState(null);
  const [error, setError] = useState(null);

  const run = async () => {
    setBusy(true);
    setPendingCount(null);
    setError(null);
    try {
      const data = await invoke(action);
      if (data.error) setError(data.error);
      else onResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await invoke('countDemoTickets');
      if (data.error) setError(data.error);
      else if (data.count > 0) setPendingCount(data.count);
      else return run();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Stack space="space.100">
      <Inline>
        <LoadingButton appearance={appearance} isLoading={busy} onClick={start}>
          {error ? 'Try again' : label}
        </LoadingButton>
      </Inline>
      {pendingCount !== null && (
        <SectionMessage appearance="warning" title="Replace the existing demo data?">
          <Text>
            {`${pendingCount} demo ticket(s) created earlier by this app will be permanently deleted before new ones are created. Tickets you created yourself are not touched.`}
          </Text>
          <Inline space="space.100">
            <Button appearance="danger" onClick={run}>
              Delete and continue
            </Button>
            <Button onClick={() => setPendingCount(null)}>Cancel</Button>
          </Inline>
        </SectionMessage>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};
