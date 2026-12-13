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
import { ADAPTER_ID } from '../src/core/constant/adapters';
import { extractEdidFromEvents, synthesizeEdidHex } from '../src/core/analysis/edid';
import { parseLog } from '../src/core/analysis/parser';
import {
  adapterKindOf,
  applyHardwareContextOverrides,
  derivePinAndSignalCheck,
  parseLaneLock,
  deriveTopologyAndCable,
} from '../src/core/analysis/signalTelemetry';
import { buildCaseConfirmationText, CaseConfirmation } from '../src/frontend/CaseConfirmation';
import { SAMPLES } from '../src/data/samples';

const HDMI_TO_DP_LABEL = adapterKindOf(ADAPTER_ID.HDMI_TO_DP).label;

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
    expect(topologyWith('pcon').connectionPath).toBe('USB-C or DisplayPort to HDMI adapter');
    expect(topologyWith('dock').connectionPath).toBe('Dock');
    expect(topologyWith('splitter').connectionPath).toBe('Splitter or switch');
    expect(topologyWith('repeater').connectionPath).toBe('AVR / Soundbar / HDMI Splitter Repeater');
  });

  it('still reads an adapter label saved by older logs as the same kind', () => {
    const { header, events } = parseLog(
      `# adapter="${HDMI_TO_DP_LABEL}"\n09:00:00.000 SNK HPD state=HIGH`,
    );
    expect(adapterKindOf(header.adapter).id).toBe(ADAPTER_ID.HDMI_TO_DP);
    expect(deriveTopologyAndCable(header, events, null, {}).connectionPath).toBe(HDMI_TO_DP_LABEL);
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
  it('checks all 5 line groups and marks each as observed, inferred or not observed', () => {
    const sample = SAMPLES.find((s) => s.id === 'hpd-storm');
    const parsed = parseLog(sample.text);
    const edid = extractEdidFromEvents(parsed.events);

    const pins = derivePinAndSignalCheck(parsed.header, parsed.events, edid);
    expect(pins).toHaveLength(5);

    const byId = Object.fromEntries(pins.map((p) => [p.id, p]));
    expect(byId['pin18-5v'].status).toBe('fail');
    expect(byId['pin18-5v']).not.toHaveProperty('voltageBand');
    expect(byId['pin19-hpd'].status).toBe('fail');
    expect(byId['pin19-hpd'].level).toMatch(/Toggling/);
    expect(byId['pin13-cec'].level).toBe('No response');
    pins.forEach((p) => expect(['observed', 'inferred', 'not-observed']).toContain(p.basis));
    expect(byId['pin19-hpd'].basis).toBe('observed');
  });

  it('never shows electrical HIGH/LOW levels for the data lanes or DDC errors', () => {
    const pins = pinsOf(SAMPLES.find((s) => s.id === 'frl-fallback').text);
    expect(pins['pin1-12-lanes'].level).toBe('2 of 3 lanes locked (L2 not locked) → TMDS');
    expect(pins['pin1-12-lanes'].status).toBe('degraded');
    const edidFail = pinsOf(SAMPLES.find((s) => s.id === 'edid-fail').text);
    expect(edidFail['pin15-16-ddc'].level).toMatch(/^EDID read failed/);
    Object.values({ ...pins, ...edidFail }).forEach((p) =>
      expect(p.level).not.toMatch(/HIGH|LOW|GLITCH/),
    );
  });

  it('marks +5V as inferred from hot-plug, and as not observed when nothing reports it', () => {
    expect(pinsOf('09:00:00.000 SNK HPD state=HIGH')['pin18-5v']).toMatchObject({
      level: 'Present',
      basis: 'inferred',
    });
    expect(pinsOf('09:00:00.000 SRC RESUME')['pin18-5v']).toMatchObject({
      level: 'No data',
      basis: 'not-observed',
      status: 'missing',
    });
  });

  it('does not infer +5V from a hot-plug drop or an EDID read alone', () => {
    const notObserved = { level: 'No data', basis: 'not-observed' };
    expect(pinsOf('09:00:00.000 SNK HPD state=LOW')['pin18-5v']).toMatchObject(notObserved);
    expect(pinsOf('09:00:00.000 SNK EDID_READ result=TIMEOUT')['pin18-5v']).toMatchObject(
      notObserved,
    );
    expect(pinsOf('09:00:00.000 SNK EDID_READ result=OK')['pin18-5v']).toMatchObject(notObserved);
  });

  it('reads the older lane_lock spelling (HIGH/LOW) in stored logs as locked/unlocked', () => {
    expect(parseLaneLock('L0:HIGH,L1:LOW')).toEqual({ locked: ['L0'], unlocked: ['L1'] });
    expect(parseLaneLock('L0:LOCK,L1:UNLOCK,L2:LOCK')).toEqual({
      locked: ['L0', 'L2'],
      unlocked: ['L1'],
    });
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
      cable: 'High Speed',
      cableLength: '3 m or more',
      adapter: 'hdmi-to-dp',
      frequency: 'Sometimes',
      timing: 'After sleep',
    });
    expect(updated.split('\n')).toHaveLength(origLineCount);
    const { header } = parseLog(updated);
    expect(header.cable).toBe('High Speed');
    expect(header.adapter).toBe(ADAPTER_ID.HDMI_TO_DP);
    expect(header.cable_length).toBe('3 m or more');
    expect(header.frequency).toBe('Sometimes');
    expect(header.timing).toBe('After sleep');
  });

  it('keeps evidence line numbers when the log has no # header (new header goes after the last line)', () => {
    const original = SAMPLES.find((s) => s.id === 'frl-fallback')
      .text.split('\n')
      .filter((line) => !line.startsWith('#'))
      .join('\n');
    const updated = applyHardwareContextOverrides(original, {
      cable: 'High Speed',
      adapter: 'none',
    });

    const evidence = (text) => analyzeLog(text).hits.flatMap((h) => h.evidence.map((e) => e.line));
    expect(evidence(updated)).toEqual(evidence(original));
    expect(updated.startsWith(original)).toBe(true);
    expect(parseLog(updated).header.cable).toBe('High Speed');
  });
});

describe('CaseConfirmation', () => {
  it('formats a shareable confirmation with the lab recipe', () => {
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
  });
});

describe('headerValue', () => {
  it('shows the adapter name for an adapter id or an older label, and leaves other values', () => {
    expect(headerValue('adapter', ADAPTER_ID.HDMI_TO_DP)).toBe(HDMI_TO_DP_LABEL);
    expect(headerValue('adapter', HDMI_TO_DP_LABEL)).toBe(HDMI_TO_DP_LABEL);
    expect(headerValue('adapter', 'unknown-thing')).toBe('unknown-thing');
    expect(headerValue('cable', 'Long Copper')).toBe('Long Copper');
  });
});

describe('adapter choices', () => {
  it('reads labels that saved logs wrote before the rename', () => {
    expect(adapterKindOf('Direct HDMI-to-HDMI (No adapter)').id).toBe(ADAPTER_ID.NONE);
    expect(adapterKindOf('USB-C / DP-to-HDMI Active Adapter (PCON)').id).toBe(ADAPTER_ID.PCON);
  });
});

describe('cable wording', () => {
  // Nothing in a log says what the cable is made of, so the text must not claim it.
  it('never claims a copper or passive cable, whatever was picked', () => {
    for (const sample of SAMPLES) {
      for (const cable of ['auto', 'High Speed', 'No label or not sure']) {
        const text = applyHardwareContextOverrides(sample.text, { cable });
        const { header, events } = parseLog(text);
        const edid = extractEdidFromEvents(events);
        const topology = deriveTopologyAndCable(header, events, edid, analyzeLog(text));
        expect(`${topology.cable.badge} ${topology.cable.summary}`).not.toMatch(/passive|copper/i);
      }
    }
  });

  it('shows the grade and the length together', () => {
    const { header, events } = parseLog(
      '# cable="High Speed" cable_length="3 m or more"\n09:00:00.000 SNK HPD state=HIGH',
    );
    expect(deriveTopologyAndCable(header, events, null, {}).cable.summary).toContain(
      'High Speed, 3 m or more',
    );
  });
});
