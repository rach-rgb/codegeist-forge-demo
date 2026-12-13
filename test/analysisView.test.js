import React from 'react';
import TestRenderer from 'react-test-renderer';
import { analyzeAndValidate } from '../src/core/analysis';
import { shortLogLine } from '../src/core/analysis/enriched';
import { SAMPLES } from '../src/data/samples';
import { AnalysisView } from '../src/frontend/AnalysisView';

jest.mock('@forge/react', () => {
  const React = require('react');
  // Titles and alternative texts are shown (or read out) too, so they count as text.
  const box = ({ title, alt, text, children }) =>
    React.createElement('div', null, title, alt, text, children);
  return new Proxy({ __esModule: true }, { get: (target, name) => target[name] ?? box });
});
jest.mock('@forge/bridge', () => ({ invoke: jest.fn() }));

/** All text shown by the view, one string; report: after pressing "Show report". */
function shownText(sample, { report = false, expertMode = false } = {}) {
  const log = sample.log ?? sample.text;
  const analysis = analyzeAndValidate(log);
  const tree = TestRenderer.create(
    React.createElement(AnalysisView, { analysis, rawText: log, expertMode }),
  );
  if (report) {
    const button = tree.root.find((node) => typeof node.props.onClick === 'function');
    TestRenderer.act(() => button.props.onClick());
  }
  const parts = [];
  const walk = (node) => {
    if (typeof node === 'string') parts.push(node);
    else node?.children?.forEach(walk);
  };
  walk(tree.toJSON());
  return parts.join(' ').replace(/\s+/g, ' ');
}

const edidSample = SAMPLES.find((s) => s.id === 'edid-fail');

describe('AnalysisView', () => {
  it('shows only the cause and the next step at first, in both modes', () => {
    for (const expertMode of [false, true]) {
      const text = shownText(edidSample, { expertMode });
      expect(text).toContain('What is happening on your PC');
      expect(text).toContain('Next step: Try another');
      expect(text).toContain('Show report');
      expect(text).not.toMatch(/Connection steps|What the log shows|How to reproduce|EDID|HPD/);
    }
  });

  it('keeps the report plain with Expert mode off', () => {
    const text = shownText(edidSample, { report: true });
    for (const part of [
      'Connection steps',
      'Display detected',
      'What the log shows',
      'Found on log line',
      'Display information',
      'How to reproduce',
    ])
      expect(text).toContain(part);
    expect(text).not.toMatch(
      /HPD|EDID_READ|CHECKSUM_FAIL|Typical causes|signal states|events? read/,
    );
  });

  it('adds technical names, log lines and codes with Expert mode on', () => {
    const text = shownText(edidSample, { report: true, expertMode: true });
    for (const part of [
      'HPD',
      'First failure',
      'log events read',
      'CHECKSUM_FAIL',
      'Reported signal states',
    ])
      expect(text).toContain(part);
    expect(text).not.toMatch(
      /Other possibilities|Evidence check|unsupported claim|Connected devices/,
    );
  });

  it('does not show internal names or the raw adapter code', () => {
    for (const sample of SAMPLES) {
      for (const expertMode of [false, true]) {
        expect(shownText(sample, { report: true, expertMode })).not.toMatch(
          /Engineering step|Matched|FRL_TRAIN failed|C_DP_TO_HDMI|DP_TO_HDMI_PASSIVE|\bR\d /,
        );
      }
    }
  });

  it('cuts a long value in a log line', () => {
    expect(shortLogLine(`EDID_READ edid=${'0'.repeat(256)}`)).toBe(
      `EDID_READ edid=${'0'.repeat(27)}…`,
    );
  });
});
