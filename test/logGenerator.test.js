import { analyzeLog } from '../src/core/analysis';
import {
  generateSeededLog,
  runSeedBenchmark,
  SCENARIO_CATALOG,
} from '../src/core/analysis/logGenerator';

describe('generateSeededLog', () => {
  it('produces identical output for the same seed and different output for different seeds', () => {
    const a1 = generateSeededLog({ scenarioId: 'frl-fallback', seed: 42 });
    const a2 = generateSeededLog({ scenarioId: 'frl-fallback', seed: 42 });
    const b = generateSeededLog({ scenarioId: 'frl-fallback', seed: 43 });

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
  });

  it('follows shared protocol data contracts (per-lane FRL, CHECKSUM_FAIL, SRC TMDS_FALLBACK, fictional names)', () => {
    const fallbackLog = generateSeededLog({ scenarioId: 'frl-fallback', seed: 7 });
    const blackLog = generateSeededLog({ scenarioId: 'frl-black', seed: 7 });
    const edidFailLog = generateSeededLog({ scenarioId: 'edid-fail', seed: 7 });

    expect(fallbackLog).toContain('SRC TMDS_FALLBACK');
    expect(fallbackLog).not.toContain('SNK TMDS_FALLBACK');
    expect(edidFailLog).toContain('result=CHECKSUM_FAIL');
    expect(edidFailLog).not.toContain('CRC_FAIL');
    expect(blackLog).not.toMatch(/rate=(?:48|40|32|24)G/);
    expect(fallbackLog).not.toMatch(/M27Q|RTX|N100/);
  });

  it('matches expected primary rule ID for every scenario when noise is none', () => {
    for (const spec of SCENARIO_CATALOG) {
      const log = generateSeededLog({ scenarioId: spec.id, seed: 101, noise: 'none' });
      const analysis = analyzeLog(log);
      expect(analysis.verdict).toBe(spec.expectedVerdict);
      if (spec.expectedRule === null) {
        expect(analysis.hits).toEqual([]);
      } else {
        expect(analysis.hits[0]?.id).toBe(spec.expectedRule);
      }
    }
  });
});

describe('runSeedBenchmark', () => {
  it('verifies seed determinism, zero false positives on normal control, and boundary probes honestly', () => {
    const report = runSeedBenchmark({ count: 35, startSeed: 1, noise: 'heavy' });

    expect(report.total).toBe(35);
    expect(report.deterministicMatches).toBe(35);
    expect(report.falsePositivesOnNormal).toBe(0);
    expect(report.boundary).toEqual(
      expect.objectContaining({
        total: 4,
        passed: 4,
      }),
    );
    expect(report.matchedExpectedRule).toBeGreaterThan(25);
    expect(report.summary).not.toMatch(/100%\s*accurate/i);
    expect(report.summary).toContain('same seed → same log (35/35)');
  });
});
