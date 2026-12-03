import React, { useEffect, useState } from 'react';
import ForgeReconciler, { CodeBlock, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { AnalysisView } from './AnalysisView';

/** 이슈 패널: createTicket 이 이슈 속성(hdmi-analysis)에 저장한 분석 결과를 보여줍니다. */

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
