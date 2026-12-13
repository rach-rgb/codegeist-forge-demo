import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { analyzeAndValidate } from '../src/core/analysis';
import { SAMPLES } from '../src/data/samples';
import { AnalysisView } from '../src/frontend/AnalysisView';
import { RootCause } from '../src/frontend/RootCause';

jest.mock('@forge/react', () => {
  const React = require('react');
  const box = ({ children, label }) =>
    React.createElement('div', label ? { label } : null, children);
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
    expect(text).toContain('Matched: EDID Read Failure');
    expect(text).toContain('Possible causes');
    expect(text).toContain('Show details');
    expect(text).toContain('Engineering step:');
  });

  it('does not show the raw adapter code in the setup line', () => {
    expect(shownText(edidSample)).not.toContain('DP_TO_HDMI_PASSIVE');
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
