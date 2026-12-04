import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  ButtonGroup,
  CodeBlock,
  Heading,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { AnalysisView } from './AnalysisView';

/**
 * Issue panel: shows the analysis createTicket stored in an issue property (hdmi-analysis)
 * and the decision record (hdmi-verdict), and records reproduction outcomes (verdicts).
 */

const DECISION_TEXT = { new: 'new ticket', add: 'added evidence', hold: 'hold', normal: 'normal' };

const VerdictSection = ({ verdict, outcomes, onRecorded }) => {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const records = verdict?.records ?? [];
  const results = verdict?.outcomes ?? [];

  const record = async (outcome) => {
    setBusy(outcome);
    setError(null);
    try {
      const result = await invoke('recordOutcome', { outcome });
      if (result.error) setError(result.error);
      else onRecorded(result.verdict);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h4">Decision record</Heading>
      {records.length === 0 && <Text>No decisions recorded.</Text>}
      {records.map((r) => (
        <Text key={r.at}>
          {r.at.slice(0, 16).replace('T', ' ')} · {DECISION_TEXT[r.decision] ?? r.decision}
          {r.followedRecommendation ? ' (as recommended)' : ` (recommended: ${DECISION_TEXT[r.recommended] ?? r.recommended})`}
          {r.provider === 'jev' ? ` · Jev ${r.jevModel ?? ''}` : ' · rules'}
          {r.team ? ` · owner team ${r.team}` : ''}
        </Text>
      ))}
      <Text>Evidence recorded: {records.filter((r) => r.decision === 'new' || r.decision === 'add').length} time(s)</Text>
      <Heading as="h4">Reproduction outcome (verdict)</Heading>
      {results.map((o) => (
        <Text key={o.at}>
          {o.at.slice(0, 16).replace('T', ' ')} · {outcomes[o.outcome] ?? o.outcome}
        </Text>
      ))}
      <ButtonGroup>
        {Object.entries(outcomes).map(([key, label]) => (
          <Button key={key} isDisabled={Boolean(busy)} onClick={() => record(key)}>
            {busy === key ? 'Saving…' : label.split(' (')[0]}
          </Button>
        ))}
      </ButtonGroup>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
};

const HEADER_ORDER = ['symptom', 'source', 'gpu', 'source_fw', 'sink', 'sink_fw', 'port', 'cable'];

const App = () => {
  const [data, setData] = useState(null);

  useEffect(() => {
    invoke('getIssueAnalysis')
      .then(setData)
      .catch((err) => setData({ error: err.message }));
  }, []);

  if (!data) return <Spinner label="Loading the analysis" />;
  if (data.error) {
    return (
      <SectionMessage appearance="warning">
        <Text>{data.error}</Text>
      </SectionMessage>
    );
  }
  if (!data.analysis) {
    return <Text>This issue has no analysis. Tickets created from the project&apos;s HDMI Log Analyzer page show their analysis here.</Text>;
  }

  const { analysis } = data;
  const rank = (key) => {
    const index = HEADER_ORDER.indexOf(key);
    return index < 0 ? HEADER_ORDER.length : index;
  };
  const header = Object.entries(analysis.header ?? {}).sort(([a], [b]) => rank(a) - rank(b));

  return (
    <Stack space="space.200">
      {header.length > 0 && (
        <Stack space="space.025">
          {header.map(([key, value]) => (
            <Text key={key}>
              {key}: {value}
            </Text>
          ))}
        </Stack>
      )}
      <AnalysisView analysis={analysis} />
      <VerdictSection
        verdict={data.verdict}
        outcomes={data.outcomes ?? {}}
        onRecorded={(verdict) => setData({ ...data, verdict })}
      />
      <Stack space="space.050">
        <Text weight="bold">Raw log{analysis.logTruncated ? ' (only the beginning was stored)' : ''}</Text>
        <CodeBlock language="text" text={analysis.log ?? ''} />
      </Stack>
      <Text>Analyzed at: {analysis.analyzedAt}</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
