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
 * 이슈 패널: createTicket 이 이슈 속성(hdmi-analysis)에 저장한 분석 결과와
 * 판정 기록(hdmi-verdict)을 보여주고, 재현 결과(Verdict)를 남깁니다.
 */

const DECISION_TEXT = { new: '새 티켓', add: '근거 추가', hold: '보류', normal: '정상' };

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
      <Heading as="h4">판정 기록</Heading>
      {records.length === 0 && <Text>판정 기록이 없습니다.</Text>}
      {records.map((r) => (
        <Text key={r.at}>
          {r.at.slice(0, 16).replace('T', ' ')} · {DECISION_TEXT[r.decision] ?? r.decision}
          {r.followedRecommendation ? ' (추천대로)' : ` (추천: ${DECISION_TEXT[r.recommended] ?? r.recommended})`}
          {r.provider === 'jev' ? ` · Jev ${r.jevModel ?? ''}` : ' · 규칙 기준'}
          {r.team ? ` · 담당 팀 ${r.team}` : ''}
        </Text>
      ))}
      <Text>근거가 쌓인 횟수: {records.filter((r) => r.decision === 'new' || r.decision === 'add').length}</Text>
      <Heading as="h4">재현 결과 (Verdict)</Heading>
      {results.map((o) => (
        <Text key={o.at}>
          {o.at.slice(0, 16).replace('T', ' ')} · {outcomes[o.outcome] ?? o.outcome}
        </Text>
      ))}
      <ButtonGroup>
        {Object.entries(outcomes).map(([key, label]) => (
          <Button key={key} isDisabled={Boolean(busy)} onClick={() => record(key)}>
            {busy === key ? '저장 중…' : label.split(' (')[0]}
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

  if (!data) return <Spinner label="분석 결과 불러오는 중" />;
  if (data.error) {
    return (
      <SectionMessage appearance="warning">
        <Text>{data.error}</Text>
      </SectionMessage>
    );
  }
  if (!data.analysis) {
    return <Text>이 이슈에는 분석 결과가 없습니다. 프로젝트의 HDMI Log Analyzer 페이지에서 티켓을 만들면 여기에 표시됩니다.</Text>;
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
        <Text weight="bold">원본 로그{analysis.logTruncated ? ' (앞부분만 저장됨)' : ''}</Text>
        <CodeBlock language="text" text={analysis.log ?? ''} />
      </Stack>
      <Text>분석 시각: {analysis.analyzedAt}</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
