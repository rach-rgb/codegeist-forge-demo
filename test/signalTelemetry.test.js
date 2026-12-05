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
    Inline: stub('Inline'),
    Link: stub('Link'),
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
  invoke: jest.fn(() => Promise.resolve({ items: [] })),
}));

import { analyzeLog } from '../src/core/analysis';
import { extractEdidFromEvents, synthesizeEdidHex } from '../src/core/analysis/edid';
import { parseLog } from '../src/core/analysis/parser';
import {
  applyHardwareContextOverrides,
  derivePinAndSignalCheck,
  deriveTopologyAndCable,
} from '../src/core/analysis/signalTelemetry';
import {
  buildReceiptText,
  CaseConfirmation,
  computeCaseTrackingStages,
  LiveCaseTracker,
  mergeTrackedCases,
} from '../src/frontend/CaseTracker';
import { SAMPLES } from '../src/data/samples';

describe('deriveTopologyAndCable', () => {
  it('detects USB-C/DP-to-HDMI PCON adapter and bandwidth-limited passive cable on frl-fallback', () => {
    const sample = SAMPLES.find((s) => s.id === 'frl-fallback');
    const parsed = parseLog(sample.text);
    const edid = extractEdidFromEvents(parsed.events);
    const analysis = analyzeLog(sample.text);

    const topo = deriveTopologyAndCable(parsed.header, parsed.events, edid, analysis);
    expect(topo.source.kind).toBe('Laptop');
    expect(topo.sink.kind).toBe('Monitor');
    expect(topo.hasAdapterOrRepeater).toBe(true);
    expect(topo.connectionPath).toContain('USB-C / DP-to-HDMI PCON');
    expect(topo.cable.status).toBe('suspect');
  });

  it('detects AVR/Splitter repeater from CEC 1.1.0.0 address on TV sink', () => {
    const tvEdidHex = synthesizeEdidHex({
      manufacturer: 'ZZH',
      cecAddress: '1.1.0.0',
      basicAudio: true,
    });
    const log = [
      '# source=Console-Tern fw=24.10',
      '# sink=TV-Heron65 fw=03.21 port=HDMI3',
      `21:00:00.100 SNK EDID_READ result=OK blocks=2 max_frl=12G edid=${tvEdidHex}`,
    ].join('\n');
    const parsed = parseLog(log);
    const edid = extractEdidFromEvents(parsed.events);
    expect(edid.cecPhysicalAddress).toBe('1.1.0.0');

    const topo = deriveTopologyAndCable(parsed.header, parsed.events, edid, analyzeLog(log));
    expect(topo.sink.kind).toBe('TV');
    expect(topo.connectionPath).toContain('AVR / Splitter Repeater (CEC 1.1.0.0)');
  });
});

describe('derivePinAndSignalCheck', () => {
  it('evaluates all 5 physical/register channels using HIGH/LOW levels and official spec voltage bands', () => {
    const sample = SAMPLES.find((s) => s.id === 'hpd-storm');
    const parsed = parseLog(sample.text);
    const edid = extractEdidFromEvents(parsed.events);

    const pins = derivePinAndSignalCheck(parsed.header, parsed.events, edid);
    expect(pins).toHaveLength(5);

    const byId = Object.fromEntries(pins.map((p) => [p.id, p]));
    expect(byId['pin18-5v'].status).toBe('fail');
    expect(byId['pin18-5v'].voltageBand).toContain('4.7V–5.3V');
    expect(byId['pin19-hpd'].status).toBe('fail');
    expect(byId['pin19-hpd'].level).toMatch(/TOGGLING/);
    expect(byId['pin13-cec'].level).toBe('OPEN / NO ACK');
  });
});

describe('applyHardwareContextOverrides', () => {
  it('preserves exact line count when updating cable, adapter, and frequency on logs with # headers', () => {
    const original = SAMPLES.find((s) => s.id === 'frl-fallback').text;
    const origLineCount = original.split('\n').length;

    expect(applyHardwareContextOverrides(original, { cable: 'auto', adapter: 'auto' })).toBe(
      original,
    );

    const updated = applyHardwareContextOverrides(original, {
      cable: 'Long Copper HDMI (>= 3m)',
      adapter: 'HDMI-to-DP Active Converter',
      frequency: 'Intermittent (1 in 5–10 attempts)',
    });
    expect(updated.split('\n')).toHaveLength(origLineCount);
    const { header } = parseLog(updated);
    expect(header.cable).toBe('Long Copper HDMI (>= 3m)');
    expect(header.adapter).toBe('HDMI-to-DP Active Converter');
    expect(header.frequency).toBe('Intermittent (1 in 5–10 attempts)');
  });
});

describe('CaseTracker & CaseConfirmation', () => {
  it('computes 4 tracking milestones using item.lastOutcome.outcome from backend tracking', () => {
    const openStages = computeCaseTrackingStages({
      key: 'NQ-5',
      status: 'In Progress',
      team: 'Display Link Team',
      lastOutcome: {
        outcome: 'confirmed',
        label: 'Confirmed (reproduced, cause is right)',
        at: '2026-12-05T00:00:00Z',
      },
      reproCount: 2,
    });
    expect(openStages.map((s) => s.id)).toEqual([
      'received',
      'triaged',
      'investigation',
      'resolved',
    ]);
    expect(openStages.map((s) => s.state)).toEqual(['done', 'done', 'done', 'pending']);
    expect(openStages[0].detail).toBe('2 report(s)');
    expect(openStages[2].detail).toBe('Reproduced (Confirmed)');

    const closedStages = computeCaseTrackingStages({
      key: 'NQ-6',
      status: 'Done',
      done: true,
      assignee: 'Alex',
    });
    expect(closedStages.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done']);
  });

  it('merges remote and session cases without duplicates and formats shareable confirmation with lab recipe', () => {
    const merged = mergeTrackedCases(
      [{ key: 'NQ-1', status: 'Done', team: 'Link Team' }],
      [
        { key: 'NQ-1', status: 'Open', summary: 'Fallback' },
        { key: 'NQ-2', status: 'Open', summary: 'EDID error' },
      ],
    );
    expect(merged).toHaveLength(2);
    expect(merged.find((m) => m.key === 'NQ-1').status).toBe('Done');

    const text = buildReceiptText({
      kind: 'new',
      key: 'NQ-2',
      issueType: 'Bug',
      url: 'https://example.atlassian.net/browse/NQ-2',
      topologyLine: 'Laptop -> Direct -> TV',
      diagnosisLine: 'R2 EDID Read Failure',
      team: 'Firmware Team',
      reproRecipeLines: ['1. Target Chain: Laptop -> TV'],
    });
    expect(text).toContain('HDMI Case Confirmation [NQ-2]');
    expect(text).toContain('Assigned / Recommended Team: Firmware Team');
    expect(text).toContain('--- Lab Reproduction Recipe ---');

    expect(
      React.isValidElement(
        React.createElement(CaseConfirmation, { confirmation: { key: 'NQ-2' } }),
      ),
    ).toBe(true);
    expect(React.isValidElement(React.createElement(LiveCaseTracker, { sessionCases: [] }))).toBe(
      true,
    );
  });
});
