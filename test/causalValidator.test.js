import { analyzeLog } from '../src/core/analysis';
import { extractCitedLineNumbers, validateReport } from '../src/core/analysis/causalValidator';

describe('extractCitedLineNumbers', () => {
  it('extracts unique 1-based line citations in order', () => {
    expect(extractCitedLineNumbers('Evidence at L2, [L7], and line 12 (see L2 again)')).toEqual([
      2, 7, 12,
    ]);
  });
});

describe('validateReport', () => {
  const sinkOnlyLog = [
    '# sink=Monitor-A27X fw=1.08 port=HDMI1',
    '10:00:00.100 SNK HPD state=HIGH',
    '10:00:00.250 SNK EDID_READ result=CHECKSUM_FAIL block=0',
    '10:00:00.450 SNK EDID_READ result=CHECKSUM_FAIL block=0',
    '10:00:00.700 SNK EDID_READ result=TIMEOUT block=0',
  ].join('\n');

  it('passes valid evidence and cautious claims', () => {
    const analysis = analyzeLog(sinkOnlyLog);
    const cautiousClaim =
      'L3 and L4 show repeated EDID read failures; DDC signal quality or EEPROM should be inspected.';
    const res = validateReport({
      hits: analysis.hits,
      claims: [cautiousClaim],
      text: sinkOnlyLog,
      hasSourceBlindSpot: true,
    });

    expect(res.passed).toBe(true);
    expect(res.verifiedLines).toBe(3);
    expect(res.droppedLines).toBe(0);
    expect(res.violations).toEqual([]);
    expect(res.sanitizedClaims).toEqual([cautiousClaim]);
  });

  it('blocks injected bad claim containing phantom citation, causal overclaim, and PC exoneration', () => {
    const analysis = analyzeLog(sinkOnlyLog);
    const badClaim =
      'L99 proves that a confirmed hardware defect in the sink LINK controller is 100% confirmed as the root cause and definitely caused by silicon degradation, which rules out all PC GPU factors.';
    const res = validateReport({
      hits: analysis.hits,
      claims: [badClaim],
      text: sinkOnlyLog,
      hasSourceBlindSpot: true,
    });

    expect(res.passed).toBe(false);
    expect(res.droppedLines).toBe(1);
    expect(res.sanitizedClaims).toEqual([]);
    expect(res.blockedClaims).toHaveLength(1);
    expect(res.violations.length).toBeGreaterThanOrEqual(3);
  });

  it('drops tampered evidence lines that do not match raw log text', () => {
    const analysis = analyzeLog(sinkOnlyLog);
    const tamperedHits = [
      {
        ...analysis.hits[0],
        evidence: [
          ...analysis.hits[0].evidence,
          { line: 2, time: '10:00:00.100', raw: '10:00:00.100 SNK FAKE_EVENT result=FAIL' },
        ],
      },
    ];

    const res = validateReport({
      hits: tamperedHits,
      claims: [],
      text: sinkOnlyLog,
      hasSourceBlindSpot: false,
    });

    expect(res.passed).toBe(false);
    expect(res.droppedLines).toBe(1);
    expect(res.verifiedLines).toBe(3);
  });
});
