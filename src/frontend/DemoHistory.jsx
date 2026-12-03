import React, { useState } from 'react';
import { Heading, Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * 프로젝트 페이지 맨 위: 데모 이력(가상 과거 티켓) 불러오기와 팀·Confluence 준비 안내.
 * 판정 게이트의 중복 후보·해결 이력·담당 팀 추천이 빈 사이트에서도 보이게 합니다.
 */

const ASSIGNED_TEXT = {
  team: '프로젝트에 연결된 팀의 팀원에게 단계별로 나눠 맡겼습니다.',
  you: '연결된 팀원이 없어 모두 내게 맡겼습니다. 팀을 연결한 뒤 새 사이트에서 다시 불러오면 팀원에게 나눠 맡깁니다.',
  none: '담당자 없이 만들었습니다.',
};

export const DemoHistory = () => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await invoke('loadDemoHistory');
      if (data.error) setError(data.error);
      else setResult(data);
    } catch (err) {
      setError(`${err.message}. 다시 누르면 남은 항목만 만듭니다.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Heading as="h3">0. 데모 준비 (처음 한 번)</Heading>
      <Text>
        데모 이력 불러오기는 가상 과거 티켓(Simulated) 11건을 이 프로젝트에 만듭니다. 해결된 티켓에는 원인·조치 코멘트가 달리고 완료로 바뀌어,
        판정 게이트에서 중복 후보, 같은 단계의 해결 이력, 해결해 본 사람이 있는 담당 팀이 보입니다. 두 번 눌러도 중복으로 만들지 않습니다.
      </Text>
      <Text>
        담당 팀 추천을 보려면 먼저 Atlassian Home 의 Teams 에서 팀(예: Display Link Team, Display Firmware Team)을 만들어 팀원을 넣고, 이
        프로젝트에 기여하는 팀으로 연결하세요. 팀 연결 뒤에 불러오면 이력 티켓을 팀원에게 나눠 맡깁니다. Confluence 진단 가이드 문서는 직접 만들어
        관련 티켓에 링크하면 됩니다 (README 참고).
      </Text>
      <Inline>
        <LoadingButton isLoading={busy} onClick={load}>
          {error ? '다시 시도' : '데모 이력 불러오기'}
        </LoadingButton>
      </Inline>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {result && (
        <SectionMessage
          appearance={result.warnings.length ? 'warning' : 'success'}
          title={
            result.created.length
              ? `데모 이력 ${result.created.length}건을 만들었습니다 (이미 있던 것 ${result.existing}건)`
              : `데모 이력 ${result.total}건이 이미 모두 있습니다`
          }
        >
          {result.assignedBy && <Text>{ASSIGNED_TEXT[result.assignedBy]}</Text>}
          {result.resolvedNow > 0 && <Text>해결된 이력 {result.resolvedNow}건을 완료로 바꿨습니다.</Text>}
          {result.created.map((c) => (
            <Text key={c.key}>
              <Link href={c.url} openNewTab>
                {c.key}
              </Link>{' '}
              {c.summary}
              {c.resolved ? ' · 해결됨' : ' · 열림'}
            </Text>
          ))}
          {result.warnings.map((warning) => (
            <Text key={warning}>{warning}</Text>
          ))}
        </SectionMessage>
      )}
    </Stack>
  );
};
