import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  CodeBlock,
  Heading,
  Inline,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { CASE_STATUS_TEXT, STATUS_CATEGORY } from '../core/constant/cases';
import { OUTCOME } from '../core/constant/outcomes';
import { CASE_STAGE_APPEARANCE } from './constant/appearance';

/**
 * Case Confirmation & 4-stage Live Case Status Tracker.
 * Aligns both customer/field reporters and internal engineering/QA teams across:
 *   1. Received -> 2. Triaged -> 3. Investigation -> 4. Resolved
 */

const CARD_BOX = xcss({
  backgroundColor: 'color.background.neutral',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius.100',
  padding: 'space.150',
});

/**
 * Computes the 4-stage lifecycle milestones shared by reporters and QA/engineering teams.
 * Reads `item.lastOutcome?.outcome` returned by `getTrackedCases` (`flows/tracking.js`).
 */
export function computeCaseTrackingStages(item = {}) {
  const reproText = item.reproCount ? `${item.reproCount} report(s)` : 'Logged';
  const owner = item.assignee || item.team || null;
  // Jira's status category decides "resolved" (getTrackedCases sets done); status names vary by workflow.
  const isResolved = Boolean(item.done);

  const outcome = item.lastOutcome?.outcome ?? null;
  let invState = 'pending';
  let invLabel = item.status ? `In queue (${item.status})` : 'Awaiting check';
  if (outcome === OUTCOME.CONFIRMED) {
    invState = 'done';
    invLabel = 'Reproduced (Confirmed)';
  } else if (outcome === OUTCOME.NEEDS_MORE_DATA) {
    invState = 'warn';
    invLabel = 'Action needed (More logs)';
  } else if (outcome === OUTCOME.REJECTED) {
    invState = 'warn';
    invLabel = 'Not reproduced / Rejected';
  } else if (isResolved) {
    invState = 'done';
    invLabel = 'Completed';
  } else if (item.statusCategory === STATUS_CATEGORY.IN_PROGRESS) {
    invState = 'done';
    invLabel = 'In progress';
  }

  return [
    { id: 'received', step: '1. Received', state: 'done', detail: reproText },
    {
      id: 'triaged',
      step: '2. Triaged',
      state: owner ? 'done' : 'pending',
      detail: owner || 'Awaiting team',
    },
    {
      id: 'investigation',
      step: '3. Investigation',
      state: invState,
      detail: invLabel,
    },
    {
      id: 'resolved',
      step: '4. Resolved',
      state: isResolved ? 'done' : 'pending',
      detail: item.status || (isResolved ? CASE_STATUS_TEXT.DONE : CASE_STATUS_TEXT.OPEN),
    },
  ];
}

/**
 * Formats a shareable plain-text Case Confirmation & Lab Reproduction Recipe.
 */
export function buildCaseConfirmationText(confirmation = {}) {
  const actionLabel =
    confirmation.kind === 'add'
      ? `Evidence appended (report #${confirmation.reproCount ?? 1})`
      : `New diagnostic case (${confirmation.issueType ?? 'Issue'})`;
  const lines = [
    `=== HDMI Case Confirmation [${confirmation.key}] ===`,
    `Status: ${actionLabel} · Issued: ${confirmation.issuedAt ?? new Date().toISOString()}`,
    confirmation.url ? `Case Status URL: ${confirmation.url}` : null,
    confirmation.topologyLine ? `Connected Devices: ${confirmation.topologyLine}` : null,
    confirmation.cableLine ? `Cable / Adapter: ${confirmation.cableLine}` : null,
    confirmation.diagnosisLine ? `Primary Diagnosis: ${confirmation.diagnosisLine}` : null,
    confirmation.team ? `Assigned / Recommended Team: ${confirmation.team}` : null,
  ];
  if (Array.isArray(confirmation.reproRecipeLines) && confirmation.reproRecipeLines.length) {
    lines.push('', '--- Lab Reproduction Recipe ---', ...confirmation.reproRecipeLines);
  }
  lines.push(
    '',
    'Next Step: Track triage, investigation, and resolution status in Jira or the Live Case Status Tracker.',
  );
  return lines.filter((l) => l !== null).join('\n');
}

/** Merges server-fetched tracked issues with newly created session confirmations without duplicates. */
export function mergeTrackedCases(remoteItems = [], sessionItems = []) {
  const byKey = new Map();
  for (const item of remoteItems) {
    if (item?.key) byKey.set(item.key, item);
  }
  for (const local of sessionItems) {
    if (!local?.key) continue;
    const existing = byKey.get(local.key);
    if (!existing) {
      byKey.set(local.key, local);
    } else {
      byKey.set(local.key, {
        ...local,
        ...existing,
        team: existing.team || local.team || null,
        // Evidence added in this session may be newer than the last fetch.
        reproCount: Math.max(existing.reproCount ?? 1, local.reproCount ?? 1),
      });
    }
  }
  return Array.from(byKey.values());
}

export const CaseConfirmation = ({ confirmation }) => {
  const [showRaw, setShowRaw] = useState(false);
  if (!confirmation) return null;

  const isAppend = confirmation.kind === 'add';
  const title = isAppend
    ? `Case Confirmation · ${confirmation.key} (Evidence #${confirmation.reproCount ?? 1} Appended)`
    : `Case Confirmation · ${confirmation.key} (Submitted)`;

  return (
    <SectionMessage appearance="success" title={title}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance="success" isBold>
            Case ID: {confirmation.key}
          </Lozenge>
          {confirmation.url && (
            <Link href={confirmation.url} openNewTab>
              Open {confirmation.key} in Jira
            </Link>
          )}
          <Text>
            Submitted{' '}
            {String(confirmation.issuedAt ?? '')
              .slice(0, 19)
              .replace('T', ' ')}{' '}
            UTC
          </Text>
        </Inline>
        {confirmation.topologyLine && <Text>Connected chain: {confirmation.topologyLine}</Text>}
        {confirmation.cableLine && <Text>Cable &amp; adapter: {confirmation.cableLine}</Text>}
        {confirmation.diagnosisLine && <Text>Diagnosis: {confirmation.diagnosisLine}</Text>}
        {confirmation.team && <Text>Routed / recommended team: {confirmation.team}</Text>}
        <Text>
          Open the issue and click {'"HDMI Analysis"'} once in the app menu next to the title to
          inspect the full diagnostic panel or record reproduction verdicts. Live status updates
          automatically in the Case Status Tracker below.
        </Text>
        {(confirmation.warnings ?? []).map((w) => (
          <Text key={w}>Note: {w}</Text>
        ))}
        <Inline space="space.100">
          <Button appearance="subtle" onClick={() => setShowRaw((v) => !v)}>
            {showRaw
              ? 'Hide shareable case summary & lab recipe'
              : 'Show shareable case summary & lab recipe'}
          </Button>
        </Inline>
        {showRaw && (
          <CodeBlock
            language="text"
            showLineNumbers={false}
            text={buildCaseConfirmationText(confirmation)}
          />
        )}
      </Stack>
    </SectionMessage>
  );
};

const CaseTrackerList = ({ cases }) =>
  cases.length === 0 ? (
    <Text>
      No tracked HDMI cases in this project yet. Create a demo issue or submit an analysis below to
      issue your first Case Confirmation.
    </Text>
  ) : (
    <Stack space="space.100">
      {cases.map((item) => {
        const stages = computeCaseTrackingStages(item);
        return (
          <Box key={item.key} xcss={CARD_BOX}>
            <Stack space="space.075">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                {item.url ? (
                  <Link href={item.url} openNewTab>
                    {item.key}
                  </Link>
                ) : (
                  <Text weight="bold">{item.key}</Text>
                )}
                <Text weight="bold">{item.summary ?? 'HDMI diagnostic case'}</Text>
              </Inline>
              <Inline space="space.075" alignBlock="center" shouldWrap>
                {stages.map((st, idx) => (
                  <Inline key={st.id} space="space.050" alignBlock="center">
                    <Text>{st.step}:</Text>
                    <Lozenge
                      appearance={CASE_STAGE_APPEARANCE[st.state] ?? 'default'}
                      isBold={st.state === 'done'}
                    >
                      {st.detail}
                    </Lozenge>
                    {idx < stages.length - 1 && <Text>→</Text>}
                  </Inline>
                ))}
              </Inline>
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );

/**
 * Fetches tracked cases and refetches whenever refreshKey changes (the page bumps it after each
 * ticket or evidence submission, including evidence added to a case that is already listed).
 */
export const LiveCaseTracker = ({ sessionCases = [], refreshKey = 0 }) => {
  const [remoteItems, setRemoteItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = () =>
    invoke('getTrackedCases')
      .then((res) => {
        if (res?.error) setError(res.error);
        else if (Array.isArray(res?.items)) {
          setRemoteItems(res.items);
          setError(null);
        }
      })
      .catch((err) => setError(err.message));

  useEffect(() => {
    load();
  }, [refreshKey]);

  const refresh = async () => {
    setLoading(true);
    await load();
    setLoading(false);
  };

  return (
    <Stack space="space.150">
      <Inline space="space.150" alignBlock="center" shouldWrap>
        <Heading as="h3">Live case status tracker</Heading>
        <LoadingButton isLoading={loading} onClick={refresh}>
          Refresh status
        </LoadingButton>
      </Inline>
      <Text>
        End-to-end visibility for both reporters and engineering teams (1. Received → 2. Triaged →
        3. Investigation → 4. Resolved), automatically synced with Jira status, assignees, and
        issue-panel verdicts.
      </Text>
      {error && (
        <SectionMessage appearance="warning">
          <Text>Could not load tracked cases: {error}</Text>
        </SectionMessage>
      )}
      <CaseTrackerList cases={mergeTrackedCases(remoteItems, sessionCases)} />
    </Stack>
  );
};
