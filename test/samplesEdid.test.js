import React from 'react';

jest.mock('@forge/react', () => {
  const ReactActual = require('react');
  const stub = (name) => {
    const Component = ({ children, ...props }) => ReactActual.createElement(name, props, children);
    Component.displayName = name;
    return Component;
  };
  return {
    __esModule: true,
    Box: stub('Box'),
    Button: stub('Button'),
    CodeBlock: stub('CodeBlock'),
    Heading: stub('Heading'),
    Image: stub('Image'),
    Inline: stub('Inline'),
    LoadingButton: stub('LoadingButton'),
    Lozenge: stub('Lozenge'),
    SectionMessage: stub('SectionMessage'),
    Stack: stub('Stack'),
    Text: stub('Text'),
    xcss: (style) => style,
  };
});

jest.mock('@forge/bridge', () => ({
  __esModule: true,
  invoke: jest.fn(),
}));

import { analyzeAndValidate } from '../src/core/analysis';
import { extractEdidFromEvents } from '../src/core/analysis/edid';
import { deriveEnrichedAnalysis } from '../src/core/analysis/enriched';
import { parseLog } from '../src/core/analysis/parser';
import { SAMPLES } from '../src/data/samples';
import { AnalysisView } from '../src/frontend/AnalysisView';

describe('built-in SAMPLES EDID payloads', () => {
  it('embeds valid 256B HF-VSDB EDID in FRL and normal samples', () => {
    for (const id of ['frl-fallback', 'frl-black', 'normal']) {
      const sample = SAMPLES.find((s) => s.id === id);
      const edid = extractEdidFromEvents(parseLog(sample.text).events);
      expect(edid).not.toBeNull();
      expect(edid.validHeader).toBe(true);
      expect(edid.checksumOk).toBe(true);
      expect(edid.maxFrl).toBe('12G×4');
      expect(edid.rawBytes).toBe(256);
    }
  });

  it('embeds a corrupted checksum 128B EDID in edid-fail sample', () => {
    const sample = SAMPLES.find((s) => s.id === 'edid-fail');
    const edid = extractEdidFromEvents(parseLog(sample.text).events);
    expect(edid).not.toBeNull();
    expect(edid.validHeader).toBe(true);
    expect(edid.checksumOk).toBe(false);
    expect(edid.rawBytes).toBe(128);
  });
});

describe('deriveEnrichedAnalysis & AnalysisView', () => {
  it('derives edid, hypotheses, and causalValidation from analyzeAndValidate', () => {
    const sample = SAMPLES.find((s) => s.id === 'frl-fallback');
    const base = analyzeAndValidate(sample.text);
    const enriched = deriveEnrichedAnalysis(base, sample.text);

    expect(enriched.edid).toMatchObject({
      manufacturer: 'ZZK',
      modelName: 'Kite27-UHD120',
      checksumOk: true,
      maxFrl: '12G×4',
    });
    expect(enriched.hypotheses.map((h) => h.kind)).toEqual(['rule', 'pc-blindspot', 'null-check']);
    expect(enriched.validation.passed).toBe(true);
    expect(enriched.validation.verifiedLines).toBe(5);

    const element = React.createElement(AnalysisView, { analysis: base, rawText: sample.text });
    expect(React.isValidElement(element)).toBe(true);
  });
});
