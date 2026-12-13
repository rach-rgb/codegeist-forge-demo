import { analyzeAndValidate } from '../src/core/analysis';
import { applyHardwareContextOverrides } from '../src/core/analysis/signalTelemetry';
import { parseLog } from '../src/core/analysis/parser';
import { CABLE_OPTIONS, CUSTOMER_EXAMPLES } from '../src/core/constant/hardware';
import { STAGE_STATUS } from '../src/core/constant/stages';
import { sampleById, SAMPLES } from '../src/data/samples';
import HISTORY from '../src/demo/history.json';

describe('built-in samples', () => {
  test('every sample has a distinct symptom for the sample list', () => {
    for (const sample of SAMPLES) expect(sample.symptom).toBeTruthy();
    expect(new Set(SAMPLES.map((s) => s.symptom)).size).toBe(SAMPLES.length);
  });

  test('the log shown on screen has no symptom, and the analyzed text carries it in the header', () => {
    for (const sample of SAMPLES) {
      expect(parseLog(sample.log).header.symptom).toBeUndefined();
      expect(parseLog(sample.text).header.symptom).toBe(sample.symptom);
      expect(applyHardwareContextOverrides(sample.log, { symptom: sample.symptom })).toBe(
        sample.text,
      );
    }
  });

  test('the Windows sample is diagnosed from what Windows records', () => {
    const analysis = analyzeAndValidate(sampleById('pc-driver-reset').text);
    expect(analysis.hits.map((h) => h.id)).toEqual(['R9']);
    expect(analysis.stages.every((s) => s.status === STAGE_STATUS.UNOBSERVED)).toBe(true);
  });
});

describe('cable values', () => {
  // Known causes compare the cable text, so written data has to use what the picker offers.
  test('samples and demo history only use the cable values the picker offers', () => {
    const offered = CABLE_OPTIONS.map((o) => o.value);
    const written = [
      ...SAMPLES.map((s) => parseLog(s.log).header.cable),
      ...HISTORY.items.map((item) => item.devices?.cable),
    ].filter(Boolean);
    expect(written.length).toBeGreaterThan(0);
    for (const cable of written) expect(offered).toContain(cable);
  });
});

describe('customer examples', () => {
  // Picking an example has to match the demo history's "same customer" cases.
  test('are the companies the demo history uses', () => {
    const used = HISTORY.items.map((item) => item.devices?.customer).filter(Boolean);
    expect([...new Set(used)].sort()).toEqual([...CUSTOMER_EXAMPLES].sort());
  });
});
