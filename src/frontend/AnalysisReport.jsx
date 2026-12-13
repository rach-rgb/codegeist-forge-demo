import React from 'react';
import { CodeBlock, Heading, Inline, Lozenge, Stack, Text } from '@forge/react';
import { errorLocationText, shortLogLine } from '../core/analysis/enriched';
import { ruleById } from '../core/analysis/rules';
import { CABLE_STATUS } from '../core/constant/hardware';
import { SIGNAL_BASIS, SIGNAL_BASIS_LABELS, STAGE_STATUS } from '../core/constant/stages';
import { EdidSection } from './EdidCheck';
import { StageDiagram } from './StageDiagram';
import {
  BASIS_APPEARANCE,
  CABLE_APPEARANCE,
  PRIORITY_APPEARANCE,
  STATUS_APPEARANCE,
} from './constant/appearance';

/**
 * The report behind "Show report": connection steps, what the log shows, and how to reproduce it.
 * expert adds technical step names, matched rule titles, log lines and failure codes.
 */

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** "line 8" or "lines 7, 8 and 9" */
const lineList = (lines) =>
  lines.length === 1
    ? `line ${lines[0]}`
    : `lines ${lines.slice(0, -1).join(', ')} and ${lines.at(-1)}`;

const HitCard = ({ hit, expert }) => (
  <Stack space="space.050">
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={PRIORITY_APPEARANCE[hit.priority] ?? 'default'}>
        {hit.priority} priority
      </Lozenge>
      <Text weight="bold">
        {expert ? hit.title : (ruleById(hit.id)?.userText?.headline ?? hit.title)}
      </Text>
    </Inline>
    {expert ? (
      <Stack space="space.050">
        <Text>Typical causes: {hit.causes.join(', ')}</Text>
        <CodeBlock
          language="text"
          showLineNumbers={false}
          text={hit.evidence.map((e) => `L${e.line}  ${shortLogLine(e.raw)}`).join('\n')}
        />
      </Stack>
    ) : (
      <Text>Found on log {lineList(hit.evidence.map((e) => e.line))}.</Text>
    )}
  </Stack>
);

/** Only the states the log gives something about. */
const PinSignalSection = ({ pinChecks = [] }) => {
  const known = pinChecks.filter((item) => item.basis !== SIGNAL_BASIS.NOT_OBSERVED);
  if (!known.length) return null;
  return (
    <Stack space="space.075">
      <Heading as="h5">Reported signal states</Heading>
      <Text>From values in the log, not electrical measurements.</Text>
      <Stack space="space.050">
        {known.map((item) => (
          <Stack key={item.id} space="space.025">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge
                appearance={STATUS_APPEARANCE[item.status] ?? 'default'}
                isBold={item.status === STAGE_STATUS.FAIL}
              >
                {item.level}
              </Lozenge>
              <Text weight="bold">{item.pin}</Text>
              {item.basis && (
                <Lozenge appearance={BASIS_APPEARANCE[item.basis] ?? 'default'}>
                  {SIGNAL_BASIS_LABELS[item.basis] ?? item.basis}
                </Lozenge>
              )}
            </Inline>
            <Text>{item.detail}</Text>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
};

/** What the requested video mode needs, when the log says which one was requested. */
const VideoModeLines = ({ bandwidth, adviceShown }) => {
  if (!bandwidth?.requested) return null;
  return (
    <Stack space="space.025">
      <Text>{bandwidth.verdictHeadline}</Text>
      {!adviceShown && bandwidth.actionAdvice && <Text>{bandwidth.actionAdvice}</Text>}
    </Stack>
  );
};

/** The cable judgement, only when the log gives a reason for one. */
const CableLine = ({ cable }) => {
  if (!cable || cable.status === CABLE_STATUS.OK) return null;
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={CABLE_APPEARANCE[cable.status] ?? 'default'}>{cable.badge}</Lozenge>
      <Text>{cable.summary}</Text>
    </Inline>
  );
};

const LogFindings = ({ analysis, enriched, expert }) => {
  const { validation, topology, pinChecks, bandwidth } = enriched;
  const unknown = analysis.unknownLines?.length;
  return (
    <Stack space="space.150">
      <Heading as="h4">What the log shows</Heading>
      {expert && (
        <Text size="small">
          {count(analysis.eventCount, 'log event')} read
          {unknown ? ` · ${count(unknown, 'line')} not understood` : ''}
          {validation.verifiedLines
            ? ` · ${count(validation.verifiedLines, 'line')} support the result`
            : ''}
          {validation.droppedLines
            ? ` · ${count(validation.droppedLines, 'line')} removed because they did not match`
            : ''}
        </Text>
      )}
      {!analysis.hits.length && <Text>No known problem was found in the log.</Text>}
      {analysis.hits.map((hit) => (
        <HitCard key={hit.id} hit={hit} expert={expert} />
      ))}
      <VideoModeLines
        bandwidth={bandwidth}
        adviceShown={Boolean(ruleById(analysis.hits[0]?.id)?.whenCertified)}
      />
      <CableLine cable={topology?.cable} />
      {expert && <PinSignalSection pinChecks={pinChecks} />}
    </Stack>
  );
};

const ReproRecipeSection = ({ recipe, expert }) => {
  if (!recipe?.lines?.length) return null;
  return (
    <Stack space="space.050">
      <Heading as="h4">How to reproduce</Heading>
      <CodeBlock
        language="text"
        showLineNumbers={false}
        text={(expert ? recipe.lines : recipe.plainLines).join('\n')}
      />
    </Stack>
  );
};

export const AnalysisReport = ({ analysis, enriched, expert }) => (
  <Stack space="space.300">
    {analysis.stages?.length > 0 && (
      <Stack space="space.075">
        <Heading as="h4">Connection steps</Heading>
        <StageDiagram stages={analysis.stages} firstFail={analysis.firstFail} plain={!expert} />
        {expert && enriched.errorLocation && (
          <Text>{errorLocationText(enriched.errorLocation)}</Text>
        )}
      </Stack>
    )}
    <LogFindings analysis={analysis} enriched={enriched} expert={expert} />
    <EdidSection edid={enriched.edid} />
    <ReproRecipeSection recipe={enriched.reproRecipe} expert={expert} />
  </Stack>
);
