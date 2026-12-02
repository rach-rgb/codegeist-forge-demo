import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/** resolver 하나를 호출하고 { data, loading } 을 돌려줍니다. */
const useResolver = (name) => {
  const [data, setData] = useState(null);
  useEffect(() => {
    invoke(name)
      .then(setData)
      .catch((err) => setData({ error: err.message }));
  }, [name]);
  return data;
};

const ErrorMessage = ({ children }) => (
  <SectionMessage appearance="warning">
    <Text>{children}</Text>
  </SectionMessage>
);

const IssueSection = () => {
  const data = useResolver('getIssueSummary');
  if (!data) return <Spinner label="이슈 불러오는 중" />;
  if (data.error) return <ErrorMessage>{data.error}</ErrorMessage>;
  return (
    <Stack space="space.050">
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

const ConfluenceSection = () => {
  const data = useResolver('getRelatedPages');
  return (
    <Stack space="space.050">
      <Heading as="h4">관련 Confluence 페이지</Heading>
      {!data && <Spinner label="Confluence 검색 중" />}
      {data?.error && <ErrorMessage>{data.error}</ErrorMessage>}
      {data?.fallback && data.pages.length > 0 && (
        <Text>제목과 맞는 페이지가 없어 최근 수정된 페이지를 보여줍니다.</Text>
      )}
      {data && !data.error && data.pages.length === 0 && (
        <Text>읽을 수 있는 Confluence 페이지가 없습니다.</Text>
      )}
      {data?.pages?.map((page) => (
        <Text key={page.id ?? page.url}>
          {page.url ? <Link href={page.url}>{page.title}</Link> : page.title}
          {page.space ? ` · ${page.space}` : ''}
        </Text>
      ))}
    </Stack>
  );
};

const GraphSection = () => {
  const data = useResolver('getMyGraphWork');
  return (
    <Stack space="space.050">
      <Heading as="h4">Teamwork Graph: 내 담당 업무</Heading>
      {!data && <Spinner label="Teamwork Graph 조회 중" />}
      {data?.error && <ErrorMessage>{data.error}</ErrorMessage>}
      {data && !data.error && data.items.length === 0 && <Text>결과가 없습니다.</Text>}
      {data?.items?.map((item) => (
        <Text key={item.id}>
          <Lozenge>{item.status}</Lozenge>{' '}
          {item.url ? <Link href={item.url}>{item.key ?? item.summary}</Link> : item.key}{' '}
          {item.summary}
        </Text>
      ))}
    </Stack>
  );
};

const App = () => (
  <Stack space="space.200">
    <IssueSection />
    <ConfluenceSection />
    <GraphSection />
  </Stack>
);

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
