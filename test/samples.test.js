import { analyzeAndValidate } from '../src/core/analysis';
import { applyHardwareContextOverrides } from '../src/core/analysis/signalTelemetry';
import { parseLog } from '../src/core/analysis/parser';
import { STAGE_STATUS } from '../src/core/constant/stages';
import { sampleById, SAMPLES } from '../src/data/samples';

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
