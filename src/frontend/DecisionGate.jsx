import React, { useState } from 'react';
import {
  Heading,
  Inline,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * 판정 게이트 카드: 추천 결정(규칙 기준, Jev 가 켜져 있으면 확신도 높은 답 반영)을 보여주고
 * 사람이 결정을 확인·변경한 뒤 실행합니다. 새 티켓은 TicketPreview 가, 근거 추가는 이 카드가 씁니다.
 */

const SOURCE_TEXT = { rule: '규칙 기준', jev: 'Jev' };
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '-');

const JevSection = ({ judge }) => {
  if (judge.provider === 'none' || judge.provider === 'skipped') return null; // 미설정이면 Jev 칸을 그리지 않습니다.
  if (judge.status === 'error') {
    return <Text>Jev 응답 없음 ({judge.error}). 이번 판정은 Jev 없이 규칙 기준으로 진행합니다.</Text>;
  }
  const answers = Object.entries(judge.answers ?? {});
  return (
    <Stack space="space.050">
      <Text weight="bold">
        Jev 판단 ({judge.model}, 기준 확신도 {pct(judge.threshold)})
      </Text>
      {answers.map(([name, a]) => (
        <Inline key={name} space="space.100" alignBlock="center">
          <Lozenge appearance={a.confidence >= judge.threshold ? 'success' : 'moved'}>{pct(a.confidence)}</Lozenge>
          <Text>
            {name}: {String(a.value)}
          </Text>
        </Inline>
      ))}
    </Stack>
  );
};

const issueLink = (item) =>
  item.url ? (
    <Link href={item.url} openNewTab>
      {item.key}
    </Link>
  ) : (
    item.key
  );

const DuplicateList = ({ duplicates }) => (
  <Stack space="space.050">
    <Text weight="bold">이미 열린 같은 단계·규칙 티켓 {duplicates.items.length}건</Text>
    {duplicates.note && <Text>{duplicates.note}</Text>}
    {duplicates.items.map((item) => (
      <Text key={item.key}>
        {issueLink(item)} {item.summary}
        {item.status ? ` · ${item.status}` : ''}
      </Text>
    ))}
  </Stack>
);

const HistoryList = ({ history }) => {
  if (!history) return null;
  if (!history.items.length) {
    return (
      <Text>
        같은 단계의 해결된 티켓이 없습니다{history.note ? ` (${history.note})` : ''}. 맨 위 {'"데모 이력 불러오기"'} 로
        가상 이력을 만들 수 있습니다.
      </Text>
    );
  }
  return (
    <Stack space="space.050">
      <Text weight="bold">
        같은 단계의 해결 이력 {history.total}건{history.total > history.items.length ? ` (최근 ${history.items.length}건 표시)` : ''}
      </Text>
      {history.note && <Text>{history.note}</Text>}
      {history.items.map((item) => (
        <Stack key={item.key} space="space.050">
          <Text>
            {issueLink(item)} {item.summary}
            {item.sameRule ? ' · 같은 규칙' : ''}
            {item.assignee ? ` · 해결: ${item.assignee.name}` : ''}
            {item.resolvedAt ? ` · ${item.resolvedAt.slice(0, 10)}` : ''}
          </Text>
          {item.note && <Text>마지막 코멘트: {item.note}</Text>}
        </Stack>
      ))}
      {history.resolvers.length > 0 && (
        <Text>해결 경험: {history.resolvers.map((r) => `${r.name} ${r.count}건`).join(', ')}</Text>
      )}
    </Stack>
  );
};

const TeamList = ({ teams, teamId }) => {
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  if (!team) return <Text>이 프로젝트에 연결된 팀을 찾지 못했습니다 (Teamwork Graph).</Text>;
  return (
    <Stack space="space.050">
      <Text weight="bold">
        담당 팀 추천: {team.name}
        {team.solved ? ` (팀원이 같은 단계 ${team.solved}건 해결)` : ''}
      </Text>
      {(team.members ?? []).map((m) => (
        <Text key={m.accountId ?? m.name}>
          {m.name}
          {m.solved ? ` · 같은 단계 ${m.solved}건 해결` : ''}
          {typeof m.hdmiLoad === 'number' ? ` · HDMI 티켓 ${m.hdmiLoad}건 담당 중` : ''}
        </Text>
      ))}
    </Stack>
  );
};

const NoTeamHint = () => (
  <Text>
    담당 팀: 이 프로젝트에 연결된 팀을 Teamwork Graph 에서 찾지 못했습니다. Atlassian Home 의 Teams 에서 팀을 만들고 이 프로젝트에 기여하는 팀으로
    연결하면, 해결 경험이 있는 팀을 추천합니다.
  </Text>
);

/** 기록용으로 서버에 보내는 판정 정보 */
export const gateRecord = (gate) => {
  const team = gate.teams.find((t) => t.id === gate.recommendation.teamId);
  return {
    recommended: gate.recommendation.decision,
    provider: gate.judge.provider === 'jev' && gate.judge.status === 'ok' ? 'jev' : 'none',
    jevModel: gate.judge.model,
    jevAnswers: gate.judge.answers,
    teamName: team?.name ?? null,
  };
};

const AddEvidence = ({ text, gate, onDone }) => {
  const options = gate.duplicates.items.map((d) => ({ label: `${d.key} ${d.summary}`, value: d.key }));
  const initial = options.find((o) => o.value === gate.recommendation.duplicateKey) ?? options[0] ?? null;
  const [target, setTarget] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!options.length) return <Text>근거를 더할 열린 티켓이 없습니다. 새 티켓을 고르세요.</Text>;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await invoke('addEvidence', { text, issueKey: target?.value, gate: gateRecord(gate) });
      if (result.error) setError(result.error);
      else onDone(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.100">
      <Select inputId="evidence-target" options={options} value={target} onChange={setTarget} />
      <Text>대상 티켓에 근거 줄이 담긴 코멘트를 달고, 재현 횟수를 하나 올립니다.</Text>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!target} onClick={run}>
          {error ? '다시 시도' : '기존 티켓에 근거 추가'}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export const DecisionGate = ({ text, gate, decision, onDecisionChange, onEvidenceAdded }) => {
  const rec = gate.recommendation;
  const options = ['new', 'add', 'hold'].map((key) => ({
    label: `${gate.decisions[key]}${key === rec.decision ? ' (추천)' : ''}`,
    value: key,
  }));

  return (
    <Stack space="space.150">
      <Heading as="h3">3. 판정 게이트</Heading>
      <SectionMessage appearance="information" title={`추천: ${gate.decisions[rec.decision]}`}>
        <Text>
          근거: {gate.rule.reasons.join(' ')} · 결정 출처 {SOURCE_TEXT[rec.source.decision]}
        </Text>
        {rec.nullHypothesis && <Text>Jev 는 근거 줄이 1순위 원인을 충분히 뒷받침하지 않는다고 봤습니다. 로그만으로 판단 불가일 수 있습니다.</Text>}
        {rec.lowConfidence.length > 0 && (
          <Text>사람 판단 필요: {rec.lowConfidence.join(', ')} 는 확신도가 기준보다 낮아 규칙 값을 썼습니다.</Text>
        )}
      </SectionMessage>
      <JevSection judge={gate.judge} />
      <DuplicateList duplicates={gate.duplicates} />
      <HistoryList history={gate.history} />
      {gate.teams.length > 0 ? <TeamList teams={gate.teams} teamId={rec.teamId} /> : <NoTeamHint />}
      <Stack space="space.050">
        <Text weight="bold">결정</Text>
        <Select
          inputId="gate-decision"
          options={options}
          value={options.find((o) => o.value === decision)}
          onChange={(option) => onDecisionChange(option.value)}
        />
      </Stack>
      {decision === 'add' && <AddEvidence text={text} gate={gate} onDone={onEvidenceAdded} />}
      {decision === 'hold' && (
        <Stack space="space.050">
          <Text>Jira 에 아무것도 쓰지 않습니다. 더 받아야 할 로그:</Text>
          {gate.holdHints.map((hint) => (
            <Text key={hint}>· {hint}</Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
};
