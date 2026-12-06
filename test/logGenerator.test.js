import { analyzeLog } from '../src/core/analysis';
import { RULE_ID } from '../src/core/constant/rules';
import { generateSeededLog, SCENARIO_CATALOG } from '../src/core/analysis/logGenerator';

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

/** 시드 재현성·잡음 내성·정상 대조군 오탐·경계 탐침을 한꺼번에 확인하는 점검 (테스트에서만 씁니다). */
function runBoundaryProbes() {
  const probes = [
    {
      id: 'hpd-5-toggles-within-2s',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.300 SNK HPD state=LOW',
        '10:00:00.600 SNK HPD state=HIGH',
        '10:00:00.900 SNK HPD state=LOW',
        '10:00:01.200 SNK HPD state=HIGH',
        '10:00:01.400 SNK EDID_READ result=OK blocks=1',
        '10:00:01.800 SNK VIDEO state=ON mode=1920x1080@60',
      ].join('\n'),
      check: (a) => !a.hits.some((h) => h.id === RULE_ID.HPD_STORM),
    },
    {
      id: 'hpd-6-toggles-at-1950ms',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.390 SNK HPD state=LOW',
        '10:00:00.780 SNK HPD state=HIGH',
        '10:00:01.170 SNK HPD state=LOW',
        '10:00:01.560 SNK HPD state=HIGH',
        '10:00:01.950 SNK HPD state=LOW',
      ].join('\n'),
      check: (a) => a.hits.some((h) => h.id === RULE_ID.HPD_STORM),
    },
    {
      id: 'edid-at-1900ms-within-threshold',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:01.900 SNK EDID_READ result=OK blocks=1',
        '10:00:02.300 SNK VIDEO state=ON mode=1920x1080@60',
      ].join('\n'),
      check: (a) =>
        !a.hits.some((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD) && a.verdict === 'normal',
    },
    {
      id: 'edid-at-2100ms-exceeds-threshold',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:02.100 SNK EDID_READ result=OK blocks=1',
      ].join('\n'),
      check: (a) => a.hits.some((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD),
    },
  ];

  const results = probes.map((probe) => {
    const analysis = analyzeLog(probe.log);
    return { id: probe.id, passed: Boolean(probe.check(analysis)) };
  });

  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    results,
  };
}

/**
 * Evaluates determinism, noise tolerance, normal-control false-positive rate, and protocol
 * window boundary probes across `count` seeds.
 */
const BENCHMARK_COUNT = 50;

function runSeedBenchmark({ count = BENCHMARK_COUNT, startSeed = 1, noise = 'heavy' } = {}) {
  const total = Math.max(1, Math.min(500, Number(count) || 50));
  let deterministicMatches = 0;
  let matchedExpectedRule = 0;
  let normalRuns = 0;
  let falsePositivesOnNormal = 0;

  for (let i = 0; i < total; i += 1) {
    const spec = SCENARIO_CATALOG[i % SCENARIO_CATALOG.length];
    const seed = startSeed + i;
    const opts = { scenarioId: spec.id, seed, jitterMs: 55, includeEdidHex: true, noise };

    const logA = generateSeededLog(opts);
    const logB = generateSeededLog(opts);
    if (logA === logB) deterministicMatches += 1;

    const analysis = analyzeLog(logA);
    if (spec.expectedRule === null) {
      normalRuns += 1;
      if (analysis.hits.length > 0) {
        falsePositivesOnNormal += 1;
      } else if (analysis.verdict === 'normal') {
        matchedExpectedRule += 1;
      }
    } else if (analysis.hits[0]?.id === spec.expectedRule) {
      matchedExpectedRule += 1;
    }
  }

  const boundary = runBoundaryProbes();
  const summary = `${total} seeded runs · same seed → same log (${deterministicMatches}/${total}) · noise-injected (${noise}): ${matchedExpectedRule}/${total} matched expected rule · normal control false positives: ${falsePositivesOnNormal}/${normalRuns} · boundary probes: ${boundary.passed}/${boundary.total}`;

  return {
    total,
    noise,
    deterministicMatches,
    matchedExpectedRule,
    normalRuns,
    falsePositivesOnNormal,
    boundary,
    summary,
  };
}
