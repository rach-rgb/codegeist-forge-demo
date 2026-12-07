import { analyzeAndValidate } from '../src/core/analysis';
import { deriveEnrichedAnalysis } from '../src/core/analysis/enriched';
import { parseLog } from '../src/core/analysis/parser';
import { buildEvidenceComment, buildTicketDraft } from '../src/core/analysis/ticket';
import { SAMPLES } from '../src/data/samples';

/**
 * Golden outputs of the built-in samples. Parsing, analysis, enriched diagnostics and ticket text
 * must stay identical while the parser gains new log formats: a snapshot diff here is a regression.
 * Update the snapshots (jest -u) only for an intended change to the canonical format's output.
 */
describe.each(SAMPLES.map((sample) => [sample.id, sample.text]))(
  'golden sample %s',
  (_id, text) => {
    const analysis = analyzeAndValidate(text);

    test('parse result', () => {
      expect(parseLog(text)).toMatchSnapshot();
    });

    test('analysis', () => {
      expect(analysis).toMatchSnapshot();
    });

    test('enriched diagnostics', () => {
      expect(deriveEnrichedAnalysis(analysis, text)).toMatchSnapshot();
    });

    test('ticket text', () => {
      expect({
        draft: buildTicketDraft(analysis, text),
        comment: buildEvidenceComment(analysis, { logText: text }),
      }).toMatchSnapshot();
    });
  },
);
