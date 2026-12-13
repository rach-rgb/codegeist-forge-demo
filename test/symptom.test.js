import { edidOnlyHex, headerSpecs } from '../src/core/analysis/edid';
import { parseLog } from '../src/core/analysis/parser';
import { applyHardwareContextOverrides } from '../src/core/analysis/signalTelemetry';
import { pcReport } from './fixtures/pcReport';

const symptom = 'Flickers after "sleep"';

test('the typed symptom joins the header of a PC report without moving lines', () => {
  const report = pcReport('09:00:00.000 SRC RESUME');
  const text = applyHardwareContextOverrides(report, { symptom });
  expect(parseLog(text).header.symptom).toBe("Flickers after 'sleep'");
  expect(text.split('\n')).toHaveLength(report.split('\n').length);
});

test('a report with no events is still read as display details', () => {
  const text = applyHardwareContextOverrides(pcReport(), { symptom });
  expect(edidOnlyHex(text)).toBeTruthy();
  expect(headerSpecs(text).symptom).toBe("Flickers after 'sleep'");
});
