import React, { useState } from 'react';
import { Button, Inline, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorMessage } from './ErrorMessage';
import { INVOKE } from '../core/constant/invoke';

/**
 * 데모 값을 채우는 버튼. 누르면 먼저 지워질 데모 티켓 수를 확인하고, 있으면 사용자가 승인한 뒤에만 실행합니다.
 * 삭제(deleteDemoTickets)와 채우기(action)는 따로 호출해 각각 리졸버 시간 제한 안에 끝나게 합니다.
 * 삭제가 하나라도 실패하면 채우지 않습니다.
 * onDataChanged: 데모 티켓을 지웠거나 만들었으면 (채우기가 실패해도) 한 번 부릅니다. 열린 판정 게이트를 새로 고치는 데 씁니다.
 */
export const DemoActionButton = ({ label, appearance, action, onResult, onDataChanged }) => {
  const [busy, setBusy] = useState(false);
  const [pendingCount, setPendingCount] = useState(null);
  const [unmanagedCount, setUnmanagedCount] = useState(0);
  const [error, setError] = useState(null);

  const run = async () => {
    const toDelete = pendingCount ?? 0;
    setBusy(true);
    setPendingCount(null);
    setError(null);
    // Deleting can partly succeed before an error, so any attempt counts as a change.
    let changed = false;
    try {
      let removed = 0;
      if (toDelete > 0) {
        changed = true;
        const cleared = await invoke(INVOKE.DELETE_DEMO_TICKETS);
        if (cleared.error) {
          setError(cleared.error);
          return;
        }
        removed = cleared.removed;
      }
      changed = true;
      const data = await invoke(action);
      if (data.error) setError(data.error);
      else onResult({ ...data, removed });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (changed) onDataChanged?.();
    }
  };

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await invoke(INVOKE.COUNT_DEMO_TICKETS);
      if (data.error) setError(data.error);
      else {
        setUnmanagedCount(data.unmanaged ?? 0);
        if (data.count > 0) setPendingCount(data.count);
        else return run();
      }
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
          {unmanagedCount > 0 && (
            <Text>
              {`${unmanagedCount} older ticket(s) with a demo label do not have ownership metadata and will not be deleted automatically. Please delete them manually once.`}
            </Text>
          )}
          <Inline space="space.100">
            <Button appearance="danger" onClick={run}>
              Delete and continue
            </Button>
            <Button onClick={() => setPendingCount(null)}>Cancel</Button>
          </Inline>
        </SectionMessage>
      )}
      {pendingCount === null && unmanagedCount > 0 && (
        <SectionMessage appearance="information" title="Legacy demo tickets skipped">
          <Text>
            {`${unmanagedCount} older ticket(s) with a demo label do not have ownership metadata and were not deleted automatically. Please delete them manually once.`}
          </Text>
        </SectionMessage>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};
