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
import { headerValue } from '../src/core/analysis/ticket';
import { ADAPTER_ID, ADAPTER_KINDS } from '../src/core/constant/adapters';
import { STATUS_CATEGORY } from '../src/core/constant/cases';
import { extractEdidFromEvents, synthesizeEdidHex } from '../src/core/analysis/edid';
import { parseLog } from '../src/core/analysis/parser';
import {
  adapterKindOf,
  applyHardwareContextOverrides,
  derivePinAndSignalCheck,
  deriveTopologyAndCable,
} from '../src/core/analysis/signalTelemetry';
import {
  buildCaseConfirmationText,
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

  const topologyWith = (adapter) => {
    const sample = SAMPLES.find((s) => s.id === 'frl-fallback');
    const text = applyHardwareContextOverrides(sample.text, { adapter });
    const parsed = parseLog(text);
    const edid = extractEdidFromEvents(parsed.events);
    return deriveTopologyAndCable(parsed.header, parsed.events, edid, analyzeLog(text));
  };

  it('treats "Direct HDMI-to-HDMI (No adapter)" as no hop, even when the log names a PCON', () => {
    const topo = topologyWith('none');
    expect(topo.hasAdapterOrRepeater).toBe(false);
    expect(topo.connectionPath).toBe('Direct HDMI-to-HDMI');
  });

  it('maps each picked adapter to its own kind instead of matching words in the label', () => {
    expect(topologyWith('hdmi-to-dp').connectionPath).toBe('HDMI-to-DP Active Converter');
    expect(topologyWith('pcon').connectionPath).toBe('USB-C / DP-to-HDMI Active Adapter (PCON)');
    expect(topologyWith('repeater').connectionPath).toBe('AVR / Soundbar / HDMI Splitter Repeater');
  });

  it('still reads an adapter label saved by older logs as the same kind', () => {
    const { header, events } = parseLog(
      `# adapter="${ADAPTER_KINDS[2].label}"\n09:00:00.000 SNK HPD state=HIGH`,
    );
    expect(adapterKindOf(header.adapter).id).toBe(ADAPTER_ID.HDMI_TO_DP);
    expect(deriveTopologyAndCable(header, events, null, {}).connectionPath).toBe(
      ADAPTER_KINDS[2].label,
    );
  });

  it('labels an HDMI-to-DP converter named in the log with hyphens or underscores', () => {
    for (const pcon of ['HDMI-TO-DP', 'HDMI_TO_DP']) {
      const { header, events } = parseLog(`# pcon=${pcon}\n09:00:00.000 SNK HPD state=HIGH`);
      expect(deriveTopologyAndCable(header, events, null, {}).connectionPath).toContain(
        'HDMI-to-DP Converter',
      );
    }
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

  const pinsOf = (log) => {
    const { header, events } = parseLog(log);
    return Object.fromEntries(derivePinAndSignalCheck(header, events, null).map((p) => [p.id, p]));
  };

  it('fails Pin 18 when +5V drops later in the capture, even if it started HIGH', () => {
    const pins = pinsOf(
      [
        '09:00:00.000 SNK HPD state=HIGH pwr_5v=HIGH',
        '09:00:05.000 SNK HPD state=LOW pwr_5v=LOW',
        '09:00:09.000 SNK HPD state=HIGH pwr_5v=HIGH',
      ].join('\n'),
    );
    expect(pins['pin18-5v'].status).toBe('fail');
  });

  it('marks Pin 19 as toggling only when rule R1 would match (same count and 2s window)', () => {
    const toggles = (gapMs) =>
      Array.from({ length: 6 }, (_, i) => {
        const ms = 1000 + i * gapMs;
        const time = `09:00:${String(Math.floor(ms / 1000)).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
        return `${time} SNK HPD state=${i % 2 ? 'LOW' : 'HIGH'}`;
      }).join('\n');

    expect(pinsOf(toggles(300))['pin19-hpd'].status).toBe('fail');
    expect(analyzeLog(toggles(300)).hits.map((h) => h.id)).toContain('R1');

    expect(pinsOf(toggles(2000))['pin19-hpd'].status).not.toBe('fail');
    expect(analyzeLog(toggles(2000)).hits.map((h) => h.id)).not.toContain('R1');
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
      adapter: 'hdmi-to-dp',
      frequency: 'Intermittent (1 in 5–10 attempts)',
    });
    expect(updated.split('\n')).toHaveLength(origLineCount);
    const { header } = parseLog(updated);
    expect(header.cable).toBe('Long Copper HDMI (>= 3m)');
    expect(header.adapter).toBe(ADAPTER_ID.HDMI_TO_DP);
    expect(header.frequency).toBe('Intermittent (1 in 5–10 attempts)');
  });

  it('keeps evidence line numbers when the log has no # header (new header goes after the last line)', () => {
    const original = SAMPLES.find((s) => s.id === 'frl-fallback')
      .text.split('\n')
      .filter((line) => !line.startsWith('#'))
      .join('\n');
    const updated = applyHardwareContextOverrides(original, {
      cable: 'Long Copper HDMI (>= 3m)',
      adapter: 'none',
    });

    const evidence = (text) => analyzeLog(text).hits.flatMap((h) => h.evidence.map((e) => e.line));
    expect(evidence(updated)).toEqual(evidence(original));
    expect(updated.startsWith(original)).toBe(true);
    expect(parseLog(updated).header.cable).toBe('Long Copper HDMI (>= 3m)');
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

    // A status name that contains "resolved" is not enough: Jira's status category decides.
    const unresolved = computeCaseTrackingStages({
      key: 'NQ-7',
      status: 'Unresolved',
      done: false,
    });
    expect(unresolved.find((s) => s.id === 'resolved').state).toBe('pending');

    // "In progress" comes from Jira's status category, not from the status name.
    const byCategory = computeCaseTrackingStages({
      key: 'NQ-8',
      status: 'Working on it',
      statusCategory: STATUS_CATEGORY.IN_PROGRESS,
    });
    expect(byCategory.find((s) => s.id === 'investigation').detail).toBe('In progress');
    const byName = computeCaseTrackingStages({ key: 'NQ-9', status: 'In Progress' });
    expect(byName.find((s) => s.id === 'investigation').state).toBe('pending');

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

    // Evidence added in this session is newer than the last fetch.
    const [afterAdd] = mergeTrackedCases(
      [{ key: 'NQ-3', reproCount: 1 }],
      [{ key: 'NQ-3', reproCount: 2 }],
    );
    expect(afterAdd.reproCount).toBe(2);

    const text = buildCaseConfirmationText({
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

describe('headerValue', () => {
  it('shows the adapter name for an adapter id or an older label, and leaves other values', () => {
    expect(headerValue('adapter', ADAPTER_ID.HDMI_TO_DP)).toBe(ADAPTER_KINDS[2].label);
    expect(headerValue('adapter', ADAPTER_KINDS[2].label)).toBe(ADAPTER_KINDS[2].label);
    expect(headerValue('adapter', 'unknown-thing')).toBe('unknown-thing');
    expect(headerValue('cable', 'Long Copper')).toBe('Long Copper');
  });
});
