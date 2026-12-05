import { analyzeLog } from '../src/core/analysis';
import { assessSourceCoverage, buildHypotheses } from '../src/core/analysis/hypotheses';

describe('assessSourceCoverage', () => {
  it('flags source blind spot when log contains only SNK events', () => {
    const log = [
      '10:00:00.100 SNK HPD state=HIGH',
      '10:00:00.250 SNK EDID_READ result=CHECKSUM_FAIL block=0',
      '10:00:00.450 SNK EDID_READ result=CHECKSUM_FAIL block=0',
      '10:00:00.700 SNK EDID_READ result=TIMEOUT block=0',
    ].join('\n');

    const analysis = analyzeLog(log);
    const coverage = assessSourceCoverage(log, analysis);
    expect(coverage.srcCount).toBe(0);
    expect(coverage.snkCount).toBe(4);
    expect(coverage.hasSourceBlindSpot).toBe(true);
    expect(coverage.canRuleOut).toBe(false);
  });

  it('rules out host hang when SRC actively performs TMDS_FALLBACK after FRL failure', () => {
    const log = [
      '09:14:01.800 SRC RESUME',
      '09:14:02.120 SNK HPD state=HIGH',
      '09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G',
      '09:14:02.610 SRC MODE_REQUEST mode=3840x2160@120 link=FRL',
      '09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT',
      '09:14:03.210 SRC TMDS_FALLBACK',
      '09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60',
    ].join('\n');

    const analysis = analyzeLog(log);
    const coverage = assessSourceCoverage(log, analysis);
    expect(coverage.hasSourceBlindSpot).toBe(false);
    expect(coverage.canRuleOut).toBe(true);
    expect(coverage.srcLines).toEqual([1, 4, 6]);
  });
});

describe('buildHypotheses', () => {
  it('always returns rule hypothesis + pc-blindspot + null-check', () => {
    const log = [
      '10:00:00.100 SNK HPD state=HIGH',
      '10:00:00.250 SNK EDID_READ result=OK blocks=2 max_frl=12G',
      '10:00:00.420 SRC MODE_REQUEST mode=3840x2160@120 link=FRL',
      '10:00:00.900 SNK FRL_TRAIN rate=10G lanes=4 result=FAIL reason=LTS3_TIMEOUT',
      '10:00:01.300 SNK FRL_TRAIN rate=8G lanes=4 result=FAIL reason=LTS3_TIMEOUT',
      '10:00:01.700 SNK FRL_TRAIN rate=6G lanes=4 result=FAIL reason=LTS3_TIMEOUT',
      '10:00:02.000 SNK VIDEO state=OFF',
    ].join('\n');

    const analysis = analyzeLog(log);
    const hypotheses = buildHypotheses(analysis, log);
    const kinds = hypotheses.map((h) => h.kind);

    expect(kinds).toEqual(['rule', 'pc-blindspot', 'null-check']);
    expect(hypotheses[0].ruleId).toBe('R3');
    expect(hypotheses[0].stage).toBe('link');
    expect(hypotheses[1].canRuleOut).toBe(false);
    expect(hypotheses[2].canRuleOut).toBe(true);
  });

  it('keeps null-check open when evidence has fewer than 3 lines', () => {
    const log = ['10:00:00.000 SNK HPD state=HIGH', '10:00:03.000 SNK ERROR code=NO_SIGNAL'].join(
      '\n',
    );

    const analysis = analyzeLog(log);
    const hypotheses = buildHypotheses(analysis, log);
    const r6 = hypotheses.find((h) => h.kind === 'rule');
    const pc = hypotheses.find((h) => h.kind === 'pc-blindspot');
    const nullCheck = hypotheses.find((h) => h.kind === 'null-check');

    expect(r6.ruleId).toBe('R6');
    expect(pc.canRuleOut).toBe(false);
    expect(nullCheck.canRuleOut).toBe(false);
  });

  it('marks normal handshake appropriately with zero rule hypotheses', () => {
    const log = [
      '09:20:01.800 SRC RESUME',
      '09:20:02.110 SNK HPD state=HIGH',
      '09:20:02.330 SNK EDID_READ result=OK blocks=2 max_frl=12G',
      '09:20:02.600 SRC MODE_REQUEST mode=3840x2160@120 link=FRL',
      '09:20:02.880 SNK FRL_TRAIN rate=12G lanes=4 result=OK',
      '09:20:03.300 SNK VIDEO state=ON mode=3840x2160@120',
    ].join('\n');

    const analysis = analyzeLog(log);
    const hypotheses = buildHypotheses(analysis, log);
    expect(hypotheses.map((h) => h.kind)).toEqual(['pc-blindspot', 'null-check']);
    expect(hypotheses[0].canRuleOut).toBe(true);
    expect(hypotheses[1].canRuleOut).toBe(false);
  });
});
