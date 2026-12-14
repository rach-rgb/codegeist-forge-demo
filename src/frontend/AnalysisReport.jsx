import React from 'react';
import { CodeBlock, Heading, Stack, Text } from '@forge/react';
import { shortLogLine } from '../core/analysis/enriched';
import { ruleById } from '../core/analysis/rules';
import { EdidSection } from './EdidCheck';
import { SignalTable } from './SignalTable';

/**
 * The report behind "Show report": what the log shows, the display and how to reproduce the result.
 * expert adds matched rule titles, log lines, signal values and failure codes.
 */

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** "line 8" or "lines 7, 8 and 9" */
const lineList = (lines) =>
  lines.length === 1
    ? `line ${lines[0]}`
    : `lines ${lines.slice(0, -1).join(', ')} and ${lines.at(-1)}`;

const HitCard = ({ hit, expert }) => (
  <Stack space="space.050">
    <Text weight="bold">
      {expert ? hit.title : (ruleById(hit.id)?.userText?.headline ?? hit.title)}
    </Text>
    {expert ? (
      <CodeBlock
        language="text"
        showLineNumbers={false}
        text={hit.evidence.map((e) => `L${e.line}  ${shortLogLine(e.raw)}`).join('\n')}
      />
    ) : (
      <Text>Found on log {lineList(hit.evidence.map((e) => e.line))}.</Text>
    )}
  </Stack>
);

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

const LogFindings = ({ analysis, enriched, expert }) => {
  const { validation, topology, pinChecks, bandwidth } = enriched;
  const unknown = analysis.unknownLines?.length;
  return (
    <Stack space="space.150">
      <Heading as="h4">What the log shows</Heading>
      {expert && Boolean(unknown || validation.droppedLines) && (
        <Text size="small">
          {[
            unknown ? `${count(unknown, 'line')} not understood` : null,
            validation.droppedLines
              ? `${count(validation.droppedLines, 'cited line')} removed because they did not match`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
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
      {topology?.cable.shown && <Text>{topology.cable.shown}</Text>}
      <SignalTable pinChecks={pinChecks} expert={expert} />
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
    <LogFindings analysis={analysis} enriched={enriched} expert={expert} />
    <EdidSection edid={enriched.edid} />
    <ReproRecipeSection recipe={enriched.reproRecipe} expert={expert} />
  </Stack>
);
