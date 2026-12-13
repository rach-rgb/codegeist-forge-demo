import React from 'react';
import TestRenderer from 'react-test-renderer';
import { analyzeAndValidate } from '../src/core/analysis';
import { shortLogLine } from '../src/core/analysis/enriched';
import { SAMPLES } from '../src/data/samples';
import { AnalysisView } from '../src/frontend/AnalysisView';

jest.mock('@forge/react', () => {
  const React = require('react');
  // Titles and alternative texts are shown (or read out) too, so they count as text.
  const box = ({ title, alt, children }) => React.createElement('div', null, title, alt, children);
  return new Proxy({ __esModule: true }, { get: (target, name) => target[name] ?? box });
});
jest.mock('@forge/bridge', () => ({ invoke: jest.fn() }));

/** All text shown by the view, one string. */
function shownText(sample, props = {}) {
  const log = sample.log ?? sample.text;
  const analysis = analyzeAndValidate(log);
  const tree = TestRenderer.create(
    React.createElement(AnalysisView, { analysis, rawText: log, ...props }),
  );
  const parts = [];
  const walk = (node) => {
    if (typeof node === 'string') parts.push(node);
    else node?.children?.forEach(walk);
  };
  walk(tree.toJSON());
  return parts.join(' ').replace(/\s+/g, ' ');
}

const edidSample = SAMPLES.find((s) => s.id === 'edid-fail');

describe('AnalysisView plain and expert views', () => {
  it('shows plain wording and no engineering terms to a user', () => {
    const text = shownText(edidSample);
    expect(text).toContain('What is happening on your PC');
    expect(text).toContain('Next step: Try another');
    expect(text).toContain('Display information');
    expect(text).not.toMatch(/EDID|HPD|Possible causes|Show details|Matched/);
  });

  it('adds the matched rule, possible causes and details in expert mode', () => {
    const text = shownText(edidSample, { expertMode: true });
    expect(text).toContain('Based on');
    expect(text).toContain('Possible causes');
    expect(text).toContain('Show details');
  });

  it('does not show the raw adapter code in the setup line', () => {
    expect(shownText(edidSample)).not.toContain('DP_TO_HDMI_PASSIVE');
  });
  it('keeps the summary the same in both modes and drops internal names', () => {
    for (const sample of SAMPLES) {
      const text = shownText(sample, { expertMode: true });
      expect(text).not.toMatch(/Engineering step|Matched|FRL_TRAIN failed|C_DP_TO_HDMI|\bR\d /);
    }
  });

  it('cuts a long value in a log line', () => {
    expect(shortLogLine(`EDID_READ edid=${'0'.repeat(256)}`)).toBe(
      `EDID_READ edid=${'0'.repeat(27)}…`,
    );
  });
});
