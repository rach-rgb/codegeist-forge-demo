import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { analyzeAndValidate } from '../src/core/analysis';
import { shortLogLine } from '../src/core/analysis/enriched';
import { SAMPLES } from '../src/data/samples';
import { AnalysisView } from '../src/frontend/AnalysisView';
import { RootCause } from '../src/frontend/RootCause';

jest.mock('@forge/react', () => {
  const React = require('react');
  // Titles, alternative and code texts and table cells are shown too, so they count as text.
  // A checkbox label stays a prop, so a test can look for it.
  const box = ({ title, alt, text, head, rows, label, children }) => {
    const cells = [head, ...(rows ?? [])].flatMap((row) => row?.cells ?? []);
    return React.createElement(
      'div',
      label ? { label } : null,
      title,
      alt,
      text,
      ...cells.map((c) => c.content),
      children,
    );
  };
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
  it('shows the cause, next step, steps and basis at first', () => {
    for (const [expertMode, step] of [
      [false, 'Display detected'],
      [true, 'HPD'],
    ]) {
      const text = shownText(edidSample, { expertMode });
      expect(text).toContain('Next step: Try another');
      expect(text).toContain(step);
      expect(text).toMatch(/Problem found in this log line: L5 .*EDID_READ/);
      expect(text).toContain('Show report');
      expect(text).not.toMatch(/What the log shows|How to reproduce|Based on/);
    }
  });

  it('keeps the report plain with Expert mode off and does not repeat the basic screen', () => {
    const text = shownText(edidSample, { report: true });
    for (const part of [
      'What the log shows',
      'Found on log line',
      'Display information',
      'How to reproduce',
    ])
      expect(text).toContain(part);
    expect(text.match(/Connection steps:/g)).toHaveLength(1);
    expect(text).not.toMatch(/HPD|Typical causes|events? read/);
  });

  it('adds log lines, codes and signal states with Expert mode on', () => {
    const text = shownText(edidSample, { report: true, expertMode: true });
    for (const part of ['CHECKSUM_FAIL', 'Signals']) expect(text).toContain(part);
    expect(text).not.toMatch(
      /Other possibilities|Evidence check|unsupported claim|Connected devices|Typical causes|priority|Gender/,
    );
  });

  it('lists the signal with a problem first, in plain words unless Expert mode is on', () => {
    const sample = SAMPLES.find((s) => s.id === 'frl-fallback');
    const plain = shownText(sample, { report: true });
    const expert = shownText(sample, { report: true, expertMode: true });
    expect(plain).toMatch(
      /Signals Signal State Note Data lanes \(pins 1–12\) Partly locked The fast link/,
    );
    expect(expert).toMatch(/Data lanes \(pins 1–12\) 2 of 3 locked L2 not locked · 192 errors/);
    expect(plain).not.toMatch(/192 errors|checksum valid/);
    expect(plain + expert).not.toMatch(/Observed|PC graphics outputs/);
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

describe('RootCause done checkbox', () => {
  const renderRootCause = async (done) => {
    const { invoke } = jest.requireMock('@forge/bridge');
    invoke.mockResolvedValue({ causes: [] });
    let tree;
    await act(async () => {
      tree = TestRenderer.create(
        React.createElement(RootCause, {
          resolution: null,
          categories: { cable: 'Cable' },
          done,
          onSaved: () => {},
        }),
      );
    });
    return JSON.stringify(tree.toJSON());
  };

  it('offers moving the ticket to Done only while the ticket is open', async () => {
    expect(await renderRootCause(false)).toContain('Also move this ticket to Done');
    expect(await renderRootCause(true)).not.toContain('Also move this ticket to Done');
  });
});
