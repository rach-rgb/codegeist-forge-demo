import TestRenderer, { act } from 'react-test-renderer';
import { SAMPLES } from '../src/data/samples';
import { synthesizeEdidHex } from '../src/core/analysis/edid';

let mockApp;
let mockAnalyzedText;
jest.mock('@forge/react', () => {
  const React = require('react');
  return new Proxy(
    { __esModule: true, default: { render: (el) => (mockApp = el) }, xcss: (s) => s },
    {
      get: (target, name) =>
        target[name] ??
        (target[name] = ({ children, ...props }) => React.createElement(name, props, children)),
    },
  );
});

jest.mock('@forge/api', () => require('./forgeApiMock'));
jest.mock('@forge/bridge', () => ({
  invoke: (name, payload) => {
    const { INVOKE } = require('../src/core/constant/invoke');
    const { analyzeLog } = require('../src/resolvers/handlers');
    if (name === INVOKE.ANALYZE_LOG) {
      mockAnalyzedText = payload.text;
      return analyzeLog({ payload, context: {} });
    }
    if (name === INVOKE.GET_DECISION)
      return Promise.resolve({ gate: { recommendation: { decision: 'wait' } } });
    return Promise.resolve({ samples: require('../src/data/samples').SAMPLES });
  },
  router: {},
}));
jest.mock('../src/frontend/DecisionGate', () => ({ DecisionGate: () => 'gate' }));
jest.mock('../src/frontend/DemoHistory', () => ({ DemoHistory: () => null }));

require('../src/frontend/ProjectPage');

const FAILING = SAMPLES.find((s) => s.id.includes('black'));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Forge calls event handlers from outside React, so each state change renders on its own.
 * The handlers are called without act() here to get the same behavior.
 */
describe('ProjectPage after an analysis', () => {
  let page;
  const find = (type, match = () => true) =>
    page.root.find((node) => node.type === type && match(node.props));
  const shown = () => JSON.stringify(page.toJSON());

  beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      page = TestRenderer.create(mockApp);
    });
    find('Tabs').props.onChange(1);
    find('TextArea').props.onChange({ target: { value: FAILING.log } });
    find('LoadingButton', (p) => p.children === 'Analyze').props.onClick();
    await flush();
    await flush();
    expect(shown()).toContain('gate');
    expect(shown()).toContain('2. Analysis');
  });

  it.each([
    ['the log is edited', () => find('TextArea').props.onChange({ target: { value: 'x' } })],
    ['another tab is opened', () => find('Tabs').props.onChange(0)],
    [
      'it is analyzed again',
      () => find('LoadingButton', (p) => p.children === 'Analyze').props.onClick(),
    ],
  ])('stays on screen when %s', async (_, change) => {
    change();
    await flush();
    await flush();
    expect(shown()).toContain('1. Log input');
  });

  it('adds the sample symptom only while the sample log is unchanged', async () => {
    const sample = SAMPLES.find((s) => s.id !== FAILING.id);
    const analyze = async () => {
      find('LoadingButton', (p) => p.children === 'Analyze').props.onClick();
      await flush();
      await flush();
    };
    find('Select', (p) => p.inputId === 'log-sample').props.onChange({ value: sample.id });
    await analyze();
    expect(mockAnalyzedText).toContain(sample.symptom);

    const own = '# symptom="Own words"\n10:00:00.000 SNK HPD state=HIGH';
    find('TextArea').props.onChange({ target: { value: own } });
    await analyze();
    expect(mockAnalyzedText).toBe(own);
  });
});

describe('ProjectPage log input', () => {
  let page;
  const find = (type) => page.root.find((node) => node.type === type);
  const shown = () => JSON.stringify(page.toJSON());

  beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      page = TestRenderer.create(mockApp);
    });
  });

  it('opens on the sample tab', () => {
    expect(find('Tabs').props.selected).toBe(1);
  });

  it('says the setup is not used when only display details are pasted', async () => {
    expect(shown()).not.toContain('Display details only');
    await act(async () => {
      find('TextArea').props.onChange({ target: { value: synthesizeEdidHex() } });
    });
    expect(shown()).toContain('Display details only');
  });
});
