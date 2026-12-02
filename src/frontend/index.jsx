import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [data, setData] = useState(null);

  useEffect(() => {
    invoke('getIssueSummary')
      .then(setData)
      .catch((err) => setData({ error: err.message }));
  }, []);

  if (!data) {
    return <Spinner label="불러오는 중" />;
  }

  if (data.error) {
    return (
      <SectionMessage appearance="error">
        <Text>{data.error}</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.100">
      <Heading as="h3">{data.key}</Heading>
      <Text>{data.summary}</Text>
      <Text>
        상태: <Lozenge>{data.status}</Lozenge>
      </Text>
      <Text>담당자: {data.assignee}</Text>
      <Text>댓글: {data.commentCount}개</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
