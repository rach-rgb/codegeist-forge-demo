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

/**
 * 판정 게이트 카드: 추천 결정(규칙 기준, Jev 가 켜져 있으면 확신도 높은 답 반영)을 보여주고
 * 사람이 결정을 확인·변경한 뒤 실행합니다. 새 티켓은 TicketPreview 가, 근거 추가는 이 카드가 씁니다.
 * t, call 은 useI18n() 의 번역 함수와 locale 을 붙이는 invoke 입니다.
 */

const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '-');

const JevSection = ({ judge, t }) => {
  if (judge.provider === 'none' || judge.provider === 'skipped') return null; // 미설정이면 Jev 칸을 그리지 않습니다.
  if (judge.status === 'error') {
    return <Text>{t('ui.gate.jevError', { error: judge.error })}</Text>;
  }
  const answers = Object.entries(judge.answers ?? {});
  return (
    <Stack space="space.050">
      <Text weight="bold">
        {t('ui.gate.jevTitle', { model: judge.model, threshold: pct(judge.threshold) })}
      </Text>
      {answers.map(([name, a]) => (
        <Inline key={name} space="space.100" alignBlock="center">
          <Lozenge appearance={a.confidence >= judge.threshold ? 'success' : 'moved'}>
            {pct(a.confidence)}
          </Lozenge>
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

const DuplicateList = ({ duplicates, t }) => (
  <Stack space="space.050">
    <Text weight="bold">{t('ui.gate.duplicates', { count: duplicates.items.length })}</Text>
    {duplicates.note && <Text>{duplicates.note}</Text>}
    {duplicates.items.map((item) => (
      <Text key={item.key}>
        {issueLink(item)} {item.summary}
        {item.status ? ` · ${item.status}` : ''}
      </Text>
    ))}
  </Stack>
);

const HistoryList = ({ history, t }) => {
  if (!history) return null;
  if (!history.items.length) {
    return (
      <Text>{t('ui.gate.noHistory', { note: history.note ? ` (${history.note})` : '' })}</Text>
    );
  }
  return (
    <Stack space="space.050">
      <Text weight="bold">
        {t('ui.gate.history', { count: history.total })}
        {history.total > history.items.length
          ? t('ui.gate.historyShown', { count: history.items.length })
          : ''}
      </Text>
      {history.note && <Text>{history.note}</Text>}
      {history.items.map((item) => (
        <Stack key={item.key} space="space.050">
          <Text>
            {issueLink(item)} {item.summary}
            {item.sameRule ? t('ui.gate.sameRule') : ''}
            {item.assignee ? t('ui.gate.resolvedBy', { name: item.assignee.name }) : ''}
            {item.resolvedAt ? ` · ${item.resolvedAt.slice(0, 10)}` : ''}
          </Text>
          {item.note && <Text>{t('ui.gate.lastComment', { note: item.note })}</Text>}
        </Stack>
      ))}
      {history.resolvers.length > 0 && (
        <Text>
          {t('ui.gate.resolvers', {
            list: history.resolvers
              .map((r) => t('ui.gate.resolverCount', { name: r.name, count: r.count }))
              .join(', '),
          })}
        </Text>
      )}
    </Stack>
  );
};

const TeamList = ({ teams, teamId, t }) => {
  const team = teams.find((x) => x.id === teamId) ?? teams[0];
  if (!team) return <Text>{t('ui.gate.noTeamFound')}</Text>;
  return (
    <Stack space="space.050">
      <Text weight="bold">
        {t('ui.gate.team', { name: team.name })}
        {team.solved ? t('ui.gate.teamSolved', { count: team.solved }) : ''}
      </Text>
      {(team.members ?? []).map((m) => (
        <Text key={m.accountId ?? m.name}>
          {m.name}
          {m.solved ? t('ui.gate.memberSolved', { count: m.solved }) : ''}
          {typeof m.hdmiLoad === 'number' ? t('ui.gate.memberLoad', { count: m.hdmiLoad }) : ''}
        </Text>
      ))}
    </Stack>
  );
};

/** 기록용으로 서버에 보내는 판정 정보 */
export const gateRecord = (gate) => {
  const team = gate.teams.find((x) => x.id === gate.recommendation.teamId);
  return {
    recommended: gate.recommendation.decision,
    provider: gate.judge.provider === 'jev' && gate.judge.status === 'ok' ? 'jev' : 'none',
    jevModel: gate.judge.model,
    jevAnswers: gate.judge.answers,
    teamName: team?.name ?? null,
  };
};

const AddEvidence = ({ text, gate, onDone, t, call }) => {
  const options = gate.duplicates.items.map((d) => ({
    label: `${d.key} ${d.summary}`,
    value: d.key,
  }));
  const initial =
    options.find((o) => o.value === gate.recommendation.duplicateKey) ?? options[0] ?? null;
  const [target, setTarget] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!options.length) return <Text>{t('ui.gate.noOpenTicket')}</Text>;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await call('addEvidence', {
        text,
        issueKey: target?.value,
        gate: gateRecord(gate),
      });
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
      <Text>{t('ui.gate.addEvidenceHelp')}</Text>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!target} onClick={run}>
          {error ? t('ui.common.retry') : t('ui.gate.addEvidence')}
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

export const DecisionGate = ({
  text,
  gate,
  decision,
  onDecisionChange,
  onEvidenceAdded,
  t,
  call,
}) => {
  const rec = gate.recommendation;
  const options = ['new', 'add', 'hold'].map((key) => ({
    label: `${gate.decisions[key]}${key === rec.decision ? t('ui.gate.recommendedMark') : ''}`,
    value: key,
  }));

  return (
    <Stack space="space.150">
      <Heading as="h3">{t('ui.gate.heading')}</Heading>
      <SectionMessage
        appearance="information"
        title={t('ui.gate.recommendation', { decision: gate.decisions[rec.decision] })}
      >
        <Text>
          {t('ui.gate.reasons', {
            reasons: gate.rule.reasons.join(' '),
            source: t(`ui.gate.source.${rec.source.decision}`),
          })}
        </Text>
        {rec.nullHypothesis && <Text>{t('ui.gate.nullHypothesis')}</Text>}
        {rec.lowConfidence.length > 0 && (
          <Text>{t('ui.gate.lowConfidence', { names: rec.lowConfidence.join(', ') })}</Text>
        )}
      </SectionMessage>
      <JevSection judge={gate.judge} t={t} />
      <DuplicateList duplicates={gate.duplicates} t={t} />
      <HistoryList history={gate.history} t={t} />
      {gate.teams.length > 0 ? (
        <TeamList teams={gate.teams} teamId={rec.teamId} t={t} />
      ) : (
        <Text>{t('ui.gate.noTeamHint')}</Text>
      )}
      <Stack space="space.050">
        <Text weight="bold">{t('ui.gate.decision')}</Text>
        <Select
          inputId="gate-decision"
          options={options}
          value={options.find((o) => o.value === decision)}
          onChange={(option) => onDecisionChange(option.value)}
        />
      </Stack>
      {decision === 'add' && (
        <AddEvidence text={text} gate={gate} onDone={onEvidenceAdded} t={t} call={call} />
      )}
      {decision === 'hold' && (
        <Stack space="space.050">
          <Text>{t('ui.gate.holdHelp')}</Text>
          {gate.holdHints.map((hint) => (
            <Text key={hint}>· {hint}</Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
};
