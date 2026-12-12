import React, { useState } from 'react';
import { Inline, LoadingButton, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorMessage } from './ErrorMessage';
import { EdidOnlyResult } from './EdidCheck';
import { INVOKE } from '../core/constant/invoke';
import { ISSUE_TEXT_LABELS } from '../core/constant/jira';

/** 이슈 글에서 찾은 것의 안내 문구 */
const foundText = (found) =>
  found.edid
    ? `Display EDID data was found in ${ISSUE_TEXT_LABELS[found.where]}.`
    : `An HDMI log (${found.events} events) was found in ${ISSUE_TEXT_LABELS[found.where]}.`;

/** 분석이 없는 이슈 패널: 이슈에 붙여 넣은 로그를 바로 분석하거나, 내장 샘플 분석을 불러올 수 있게 합니다. */
export const EmptyPanel = ({ found, onLoaded }) => {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [edidOnly, setEdidOnly] = useState(null);

  const run = async (action) => {
    setBusy(action);
    setError(null);
    try {
      const result = await invoke(action);
      if (result.error) setError(result.error);
      else if (result.edidOnly) setEdidOnly(result.edidOnly);
      else onLoaded(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const sampleButton = (
    <LoadingButton
      appearance={found ? 'subtle' : 'default'}
      isLoading={busy === INVOKE.LOAD_SAMPLE_ANALYSIS}
      isDisabled={Boolean(busy)}
      onClick={() => run(INVOKE.LOAD_SAMPLE_ANALYSIS)}
    >
      Load sample analysis into this issue
    </LoadingButton>
  );

  return (
    <Stack space="space.100">
      {found ? (
        <>
          <Text>{foundText(found)}</Text>
          <Inline space="space.100">
            <LoadingButton
              appearance="primary"
              isLoading={busy === INVOKE.ANALYZE_ISSUE_LOG}
              isDisabled={Boolean(busy)}
              onClick={() => run(INVOKE.ANALYZE_ISSUE_LOG)}
            >
              {found.edid ? 'Check this EDID' : 'Analyze this log'}
            </LoadingButton>
            {sampleButton}
          </Inline>
          {!found.edid && <Text>The analysis is saved to this issue. No comment is added.</Text>}
        </>
      ) : (
        <>
          <Text>
            This issue has no analysis yet. Paste an HDMI log into the description or a comment,
            then reopen this panel to analyze it.
          </Text>
          <Text>
            To see the panel right away, load the analysis of the built-in sample log. It is marked
            as simulated and nothing else is written (no comment, no decision record).
          </Text>
          <Inline>{sampleButton}</Inline>
        </>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {edidOnly && (
        <>
          <Text>This check is not saved. It disappears when you close the panel.</Text>
          <EdidOnlyResult edidOnly={edidOnly} title="Display check" />
        </>
      )}
    </Stack>
  );
};
