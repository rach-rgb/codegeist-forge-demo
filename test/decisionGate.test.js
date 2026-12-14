import React from 'react';
import TestRenderer from 'react-test-renderer';
import { analyzeAndValidate } from '../src/core/analysis';
import { DECISION_LABELS } from '../src/core/gate/recommend';
import { sampleById } from '../src/data/samples';
import { DecisionGate } from '../src/frontend/DecisionGate';

jest.mock('@forge/react', () => {
  const React = require('react');
  // 각 UI Kit 컴포넌트를 이름 그대로의 요소로 그려 props 를 확인할 수 있게 합니다.
  return new Proxy(
    { __esModule: true },
    {
      get: (target, name) =>
        target[name] ??
        (target[name] = ({ children, ...props }) => React.createElement(name, props, children)),
    },
  );
});
jest.mock('@forge/bridge', () => ({ invoke: jest.fn() }));

const analysis = analyzeAndValidate(sampleById('frl-fallback').text);

const gateWith = (items, decision = 'new') => ({
  recommendation: { decision, duplicateKey: items[0]?.key ?? null },
  decisions: DECISION_LABELS,
  duplicates: { source: 'jql', items },
  history: { total: 0, items: [], resolvers: [] },
  knownCauses: { causes: 0, cases: 0, items: [] },
  teams: [],
  holdHints: ['What you saw (the symptom), in one line'],
  rule: { reasons: [] },
});

const render = (gate, decision) =>
  TestRenderer.create(
    React.createElement(DecisionGate, {
      text: 'log',
      analysis,
      gate,
      decision,
      onDecisionChange: jest.fn(),
      onEvidenceAdded: jest.fn(),
      onGateChanged: jest.fn(),
    }),
  ).root;

const decisionValues = (root) =>
  root.find((n) => n.props.inputId === 'gate-decision').props.options.map((o) => o.value);

describe('DecisionGate', () => {
  it('offers joining a ticket only when an open ticket was found', () => {
    expect(decisionValues(render(gateWith([{ key: 'NQ-1', summary: 'x' }]), 'new'))).toEqual([
      'new',
      'add',
      'hold',
    ]);
    expect(decisionValues(render(gateWith([]), 'new'))).toEqual(['new', 'hold']);
  });

  it('does not show the join form for a stale choice when no open ticket is left', () => {
    const root = render(gateWith([]), 'add');
    expect(root.findAll((n) => n.props.inputId === 'evidence-target')).toHaveLength(0);
    expect(root.findAll((n) => n.type === 'LoadingButton')).toHaveLength(0);
  });

  it('shows the collect-logs checklist under the decision when it is picked', () => {
    const root = render(gateWith([], 'hold'), 'hold');
    const boxes = root.findAll((n) => n.type === 'Checkbox');
    expect(boxes.map((b) => b.props.label)).toEqual(['What you saw (the symptom), in one line']);
  });

  it('reads a gate without a duplicates block', () => {
    const gate = { ...gateWith([]), duplicates: undefined };
    expect(decisionValues(render(gate, 'new'))).toEqual(['new', 'hold']);
  });
});
