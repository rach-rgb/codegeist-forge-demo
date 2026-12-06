import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  ButtonGroup,
  CodeBlock,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { headerLabel, headerValue } from '../core/analysis/ticket';
import { HEADER_LABELS } from '../core/constant/headers';
import { AnalysisView } from './AnalysisView';
import { EmptyPanel } from './EmptyPanel';
import { ErrorMessage } from './ErrorMessage';
import { RootCause } from './RootCause';

/**
 * 이슈 패널: createTicket 이 이슈 속성(hdmi-analysis)에 저장한 분석 결과와
 * 판정 기록(hdmi-verdict)을 보여주고, 재현 결과(Verdict)와 원인 확정(hdmi-resolution)을 남깁니다.
 * 원인 티켓(hdmi-cause)이면 그 원인만 보여줍니다.
 */

/** 판정 기록에 쓰는 짧은 결정 이름 */
const DECISION_TEXT = { new: 'New ticket', add: 'Added evidence', hold: 'Hold', normal: 'Normal' };
const decisionText = (key) => (key ? (DECISION_TEXT[key] ?? key) : '-');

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
          {r.at.slice(0, 16).replace('T', ' ')} · {decisionText(r.decision)}
          {r.followedRecommendation
            ? ' (as recommended)'
            : ` (recommended: ${decisionText(r.recommended)})`}
          {r.team ? ` · owner team ${r.team}` : ''}
        </Text>
      ))}
      <Text>
        Evidence count: {records.filter((r) => r.decision === 'new' || r.decision === 'add').length}
      </Text>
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
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};

/** 원인 티켓: 이 원인으로 확정된 티켓은 이 티켓에 링크됩니다. */
const CauseTicket = ({ cause, categories }) => (
  <Stack space="space.100">
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance="new">Known cause</Lozenge>
      <Text weight="bold">{cause.title}</Text>
    </Inline>
    <Text>Category: {categories[cause.category] ?? cause.category}</Text>
    <Text>
      Tickets with this root cause are linked to this one. The decision gate shows this cause, its
      fixes and who fixed it when a new log has the same symptom.
    </Text>
  </Stack>
);

/** 머리줄 표시 순서는 HEADER_LABELS 의 키 순서입니다. */
const HEADER_ORDER = Object.keys(HEADER_LABELS);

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
  const categories = data.causeCategories ?? {};
  if (data.knowledge?.cause)
    return <CauseTicket cause={data.knowledge.cause} categories={categories} />;
  const verdictSection = (
    <VerdictSection
      verdict={data.verdict}
      outcomes={data.outcomes ?? {}}
      onRecorded={(verdict) => setData({ ...data, verdict })}
    />
  );
  // Without a stored analysis, still show decisions already recorded on this issue.
  if (!data.analysis) {
    return (
      <Stack space="space.200">
        <EmptyPanel onLoaded={setData} />
        {data.verdict && verdictSection}
      </Stack>
    );
  }

  const { analysis } = data;
  const rank = (key) => {
    const index = HEADER_ORDER.indexOf(key);
    return index < 0 ? HEADER_ORDER.length : index;
  };
  const header = Object.entries(analysis.header ?? {}).sort(([a], [b]) => rank(a) - rank(b));

  return (
    <Stack space="space.200">
      {analysis.sample && (
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance="new">{analysis.sample.kind ?? 'Simulated'}</Lozenge>
          <Text>
            From the built-in sample &quot;{analysis.sample.title}&quot;: synthetic log, fictional
            devices.
          </Text>
        </Inline>
      )}
      {header.length > 0 && (
        <Stack space="space.025">
          {header.map(([key, value]) => (
            <Text key={key}>
              {headerLabel(key)}: {headerValue(key, value)}
            </Text>
          ))}
        </Stack>
      )}
      <AnalysisView analysis={analysis} rawText={analysis.log ?? ''} />
      {verdictSection}
      {analysis.hits?.length > 0 && (
        <RootCause
          resolution={data.knowledge?.resolution ?? null}
          categories={categories}
          onSaved={(resolution) =>
            setData({ ...data, knowledge: { ...data.knowledge, resolution } })
          }
        />
      )}
      <Stack space="space.050">
        <Text weight="bold">
          Raw log{analysis.logTruncated ? ' (only the beginning was stored)' : ''}
        </Text>
        <CodeBlock language="text" text={analysis.log ?? ''} />
      </Stack>
      <Text>Analyzed at: {analysis.analyzedAt}</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
