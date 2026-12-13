import React, { useState } from 'react';
import { Button, CodeBlock, Heading, Inline, SectionMessage, Stack, Text } from '@forge/react';
import { deriveEnrichedAnalysis, shortLogLine } from '../core/analysis/enriched';
import { ruleById } from '../core/analysis/rules';
import { isPcWindowsCapture } from '../core/analysis/stages';
import { isCertifiedCable } from '../core/constant/hardware';
import { VERDICT } from '../core/constant/verdict';
import { AnalysisReport } from './AnalysisReport';
import { EdidSection } from './EdidCheck';
import { StageDiagram } from './StageDiagram';
import { VERDICT_APPEARANCE } from './constant/appearance';

/**
 * Shared analysis presenter used by both the Project Page and the Issue Panel.
 * Shows the cause, what to do, the connection steps and the log line behind it; the rest is in the report.
 * expertMode changes the step names and how much technical detail the report shows.
 */

/** Summary title and message per analysis verdict */
const VERDICT_SUMMARY = {
  issue: { title: 'Issue found' },
  normal: {
    title: 'Normal',
    text: 'The connection reached video and no problem was found. No ticket needed.',
  },
  unknown: {
    title: 'Needs a fuller log',
    text: 'No problem was matched, but video never started. Check that the log is complete.',
  },
  empty: { title: 'No events', text: 'No events were recognized. Check the log format.' },
};

/** Windows PC reports record no video state, so an unknown verdict is not "video never started". */
const PC_REPORT_UNKNOWN_SUMMARY = {
  title: 'Not enough to judge',
  text: 'No problem was matched. A Windows PC report cannot show whether video came on, so this is not a clean result.',
};

/** Summary when the input holds only a display's EDID and no connection events */
const EDID_ONLY_SUMMARY = {
  title: 'Display only',
  text: 'Display information was read. Add the connection log to check the connection steps.',
};

/** Diagnosis and next step in one box. */
const SummarySection = ({ analysis, edidOnly }) => {
  const pcUnknown =
    analysis.verdict === VERDICT.UNKNOWN && isPcWindowsCapture(analysis.header?.capture);
  const summary = edidOnly
    ? EDID_ONLY_SUMMARY
    : pcUnknown
      ? PC_REPORT_UNKNOWN_SUMMARY
      : (VERDICT_SUMMARY[analysis.verdict] ?? VERDICT_SUMMARY.unknown);
  const primary = analysis.hits?.[0];
  const rule = primary ? ruleById(primary.id) : null;
  const certified = isCertifiedCable(analysis.header) && rule?.whenCertified;
  const nextStep = certified?.tryFirst ?? rule?.userText?.tryFirst ?? primary?.repro?.[0] ?? null;

  return (
    <Stack space="space.075">
      <Heading as="h4">What is happening on your PC</Heading>
      <SectionMessage
        appearance={edidOnly ? 'information' : (VERDICT_APPEARANCE[analysis.verdict] ?? 'warning')}
        title={primary ? (rule?.userText?.headline ?? primary.title) : summary.title}
      >
        {!primary && <Text>{summary.text}</Text>}
        {rule?.userText && <Text>{rule.userText.explanation}</Text>}
        {nextStep && <Text weight="bold">Next step: {nextStep}</Text>}
      </SectionMessage>
    </Stack>
  );
};

/** The log line where the first problem shows; nothing when no problem was found. */
const ProblemLine = ({ analysis, location }) => {
  const evidence = analysis.hits
    ?.flatMap((hit) => hit.evidence)
    .find((e) => e.line === location?.line);
  if (!evidence) return null;
  return (
    <Stack space="space.050">
      <Text>Problem found in this log line:</Text>
      <CodeBlock
        language="text"
        showLineNumbers={false}
        text={`L${evidence.line}  ${shortLogLine(evidence.raw)}`}
      />
    </Stack>
  );
};

export const AnalysisView = ({ analysis, rawText = '', expertMode = false }) => {
  const [showReport, setShowReport] = useState(false);
  const enriched = deriveEnrichedAnalysis(analysis, rawText);
  // EDID only (no events): there is nothing to report on, so the display information is shown directly.
  const edidOnly = !analysis.eventCount && Boolean(enriched.edid);

  return (
    <Stack space="space.200">
      <SummarySection analysis={analysis} edidOnly={edidOnly} />
      {!edidOnly && analysis.eventCount > 0 && (
        <Stack space="space.075">
          <StageDiagram
            stages={analysis.stages}
            firstFail={analysis.firstFail}
            plain={!expertMode}
          />
          <ProblemLine analysis={analysis} location={enriched.errorLocation} />
        </Stack>
      )}
      {edidOnly ? (
        <EdidSection edid={enriched.edid} />
      ) : (
        <Inline>
          <Button appearance="subtle" onClick={() => setShowReport((v) => !v)}>
            {showReport ? 'Hide report' : 'Show report'}
          </Button>
        </Inline>
      )}
      {!edidOnly && showReport && (
        <AnalysisReport analysis={analysis} enriched={enriched} expert={expertMode} />
      )}
    </Stack>
  );
};
