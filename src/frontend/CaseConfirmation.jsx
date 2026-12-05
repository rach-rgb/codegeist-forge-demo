import React, { useState } from 'react';
import {
  Button,
  CodeBlock,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';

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
  lines.push('', 'Next Step: Track triage, investigation, and resolution status in Jira.');
  return lines.filter((l) => l !== null).join('\n');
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
          inspect the full diagnostic panel or record reproduction verdicts.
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
