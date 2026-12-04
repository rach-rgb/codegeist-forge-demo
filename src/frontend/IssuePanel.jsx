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
import { AnalysisView } from './AnalysisView';
import { useI18n } from './i18n';

/**
 * 이슈 패널: createTicket 이 이슈 속성(hdmi-analysis)에 저장한 분석 결과와
 * 판정 기록(hdmi-verdict)을 보여주고, 재현 결과(Verdict)를 남깁니다.
 */

const VerdictSection = ({ verdict, outcomes, onRecorded, t, call }) => {
  const decisionText = (key) => (key ? t(`ui.panel.decision.${key}`) : '-');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const records = verdict?.records ?? [];
  const results = verdict?.outcomes ?? [];

  const record = async (outcome) => {
    setBusy(outcome);
    setError(null);
    try {
      const result = await call('recordOutcome', { outcome });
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
      <Heading as="h4">{t('ui.panel.records')}</Heading>
      {records.length === 0 && <Text>{t('ui.panel.noRecords')}</Text>}
      {records.map((r) => (
        <Text key={r.at}>
          {r.at.slice(0, 16).replace('T', ' ')} · {decisionText(r.decision)}
          {r.followedRecommendation
            ? t('ui.panel.followed')
            : t('ui.panel.recommended', { decision: decisionText(r.recommended) })}
          {r.provider === 'jev' ? ` · Jev ${r.jevModel ?? ''}` : t('ui.panel.ruleBased')}
          {r.team ? t('ui.panel.team', { name: r.team }) : ''}
        </Text>
      ))}
      <Text>
        {t('ui.panel.evidenceCount', {
          count: records.filter((r) => r.decision === 'new' || r.decision === 'add').length,
        })}
      </Text>
      <Heading as="h4">{t('ui.panel.outcomes')}</Heading>
      {results.map((o) => (
        <Text key={o.at}>
          {o.at.slice(0, 16).replace('T', ' ')} · {outcomes[o.outcome] ?? o.outcome}
        </Text>
      ))}
      <ButtonGroup>
        {Object.entries(outcomes).map(([key, label]) => (
          <Button key={key} isDisabled={Boolean(busy)} onClick={() => record(key)}>
            {busy === key ? t('ui.common.saving') : label.split(' (')[0]}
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
/** 머리줄 키 이름 (카탈로그 header.*, 없으면 키 그대로) */
const headerLabel = (t, key) => {
  const label = t(`header.${key}`);
  return label === `header.${key}` ? key : label;
};

const App = () => {
  const { t, call, ready } = useI18n();
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!ready) return;
    call('getIssueAnalysis')
      .then(setData)
      .catch((err) => setData({ error: err.message }));
  }, [ready, call]);

  if (!data) return <Spinner label={t('ui.panel.loading')} />;
  if (data.error) {
    return (
      <SectionMessage appearance="warning">
        <Text>{data.error}</Text>
      </SectionMessage>
    );
  }
  if (!data.analysis) {
    return <Text>{t('ui.panel.empty')}</Text>;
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
              {headerLabel(t, key)}: {value}
            </Text>
          ))}
        </Stack>
      )}
      <AnalysisView analysis={analysis} t={t} />
      <VerdictSection
        t={t}
        call={call}
        verdict={data.verdict}
        outcomes={data.outcomes ?? {}}
        onRecorded={(verdict) => setData({ ...data, verdict })}
      />
      <Stack space="space.050">
        <Text weight="bold">
          {t(analysis.logTruncated ? 'ui.panel.logTruncated' : 'ui.panel.log')}
        </Text>
        <CodeBlock language="text" text={analysis.log ?? ''} />
      </Stack>
      <Text>{t('ui.panel.analyzedAt', { at: analysis.analyzedAt })}</Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
