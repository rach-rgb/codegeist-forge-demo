import { analyzeLog } from '../src/core/analysis';
import {
  buildLabReproRecipe,
  calculateModeBandwidth,
  evaluateBandwidthAndCompatibility,
  evaluateEdidModes,
} from '../src/core/analysis/bandwidthMatrix';
import { extractEdidFromEvents, parseEdidHex, synthesizeEdidHex } from '../src/core/analysis/edid';
import { parseLog } from '../src/core/analysis/parser';
import { deriveTopologyAndCable } from '../src/core/analysis/signalTelemetry';
import { analyzeAndValidate } from '../src/core/analysis';
import { deriveEnrichedAnalysis } from '../src/core/analysis/enriched';
import { SAMPLES } from '../src/data/samples';

describe('calculateModeBandwidth', () => {
  it('classifies 1080p60 as HDMI 1.4, 4K60 8bpc as HDMI 2.0, and 4K60 10bpc HDR / 4K120 as exceeding HDMI 2.0', () => {
    const fhd60 = calculateModeBandwidth({ mode: '1920x1080@60', bpc: 8, colorFormat: 'RGB' });
    expect(fhd60.pixelClockMhz).toBe(148.5);
    expect(fhd60.requiredSpec).toBe('HDMI 1.4');

    const uhd60_8bpc = calculateModeBandwidth({ mode: '3840x2160@60', bpc: 8, colorFormat: 'RGB' });
    expect(uhd60_8bpc.pixelClockMhz).toBe(594);
    expect(uhd60_8bpc.tmdsGbps).toBe(17.82);
    expect(uhd60_8bpc.requiredSpec).toBe('HDMI 2.0');

    const uhd60_hdr = calculateModeBandwidth({ mode: '3840x2160@60', bpc: 10, colorFormat: 'RGB' });
    expect(uhd60_hdr.tmdsGbps).toBeCloseTo(22.28, 1);
    expect(uhd60_hdr.requiredSpec).toBe('HDMI 2.1 (FRL)');

    const uhd120 = calculateModeBandwidth({ mode: '3840x2160@120', bpc: 8, colorFormat: 'RGB' });
    expect(uhd120.pixelClockMhz).toBe(1188);
    expect(uhd120.requiredSpec).toBe('HDMI 2.1 (FRL)');
  });
});

describe('evaluateEdidModes', () => {
  const byMode = (result) => Object.fromEntries(result.modes.map((m) => [m.mode, m]));

  it('HDMI 2.0 sink: 4K60 8bpc fits, 4K60 10bpc and 4K120 do not', () => {
    const edid = parseEdidHex(synthesizeEdidHex({ maxFrl: null, hdmiMaxTmdsMhz: 600 }));
    const result = evaluateEdidModes(edid);
    expect(result.sinkSpec.id).toBe('hdmi-2.0');
    const modes = byMode(result);
    expect(modes['3840x2160@60']).toMatchObject({ fits8bpc: true, fits10bpc: false });
    expect(modes['3840x2160@120'].fits8bpc).toBe(false);
    expect(modes['1920x1080@60']).toMatchObject({ fits8bpc: true, fits10bpc: true });
  });

  it('HDMI 2.1 12G×4 sink: 4K120 fits, 8K60 needs DSC when the sink supports it', () => {
    const edid = parseEdidHex(synthesizeEdidHex({ maxFrl: '12G×4', dsc1p2: true }));
    const modes = byMode(evaluateEdidModes(edid));
    expect(modes['3840x2160@120'].fits8bpc).toBe(true);
    expect(modes['7680x4320@60']).toMatchObject({ fits8bpc: false, needsDsc: true });
  });

  it('unknown sink capability gives null instead of a guess', () => {
    const edid = parseEdidHex(synthesizeEdidHex({ maxFrl: null }));
    const result = evaluateEdidModes(edid);
    expect(result.sinkSpec.maxGbps).toBeNull();
    expect(result.modes.every((m) => m.fits8bpc === null)).toBe(true);
  });
});

describe('evaluateBandwidthAndCompatibility', () => {
  it('recommends a certified HDMI 2.1 cable when the sink supports FRL 12G×4 but the link failed', () => {
    const sample = SAMPLES.find((s) => s.id === 'frl-fallback');
    const parsed = parseLog(sample.text);
    const edid = extractEdidFromEvents(parsed.events);
    const analysis = analyzeLog(sample.text);
    const topology = deriveTopologyAndCable(parsed.header, parsed.events, edid, analysis);

    const bw = evaluateBandwidthAndCompatibility({
      analysis,
      events: parsed.events,
      edid,
      topology,
    });

    expect(bw.actionAdvice).toContain('certified Ultra High Speed');
  });

  it('warns that cable swap will not fix an HDMI 1.4-capped port and flags Deep Color OSD when 4K EDID lacks HF-VSDB', () => {
    const hdmi14Edid = parseEdidHex(
      synthesizeEdidHex({
        manufacturer: 'ZZX',
        modelName: 'Office4K-60',
        width: 3840,
        height: 2160,
        maxFrl: null,
        hdmiMaxTmdsMhz: 340,
      }),
    );

    const bw = evaluateBandwidthAndCompatibility({
      analysis: { requestedMode: '3840x2160@60', hits: [] },
      edid: hdmi14Edid,
    });

    expect(bw.sinkSpec.id).toBe('hdmi-1.4');
    expect(bw.deepColorOffSuspect).toBe(true);
    expect(bw.actionAdvice).toContain('HDMI Ultra HD Deep Color');
  });

  it('says it cannot check the mode when there is no display information, and gives no advice', () => {
    const bw = evaluateBandwidthAndCompatibility({
      analysis: { requestedMode: '3840x2160@60', hits: [] },
      edid: null,
    });
    expect(bw.verdictHeadline).toBe('Not enough display information to check this video mode.');
    expect(bw.actionAdvice).toBeNull();
  });
});

describe('buildLabReproRecipe', () => {
  it('generates a 5-line QA reproduction checklist including trigger, model name, and timing offset', () => {
    const sample = SAMPLES.find((s) => s.id === 'frl-fallback');
    const parsed = parseLog(sample.text);
    const edid = extractEdidFromEvents(parsed.events);
    const analysis = analyzeLog(sample.text);
    const topology = deriveTopologyAndCable(parsed.header, parsed.events, edid, analysis);
    const bandwidth = evaluateBandwidthAndCompatibility({
      analysis,
      events: parsed.events,
      edid,
    });

    const recipe = buildLabReproRecipe({
      analysis,
      header: parsed.header,
      events: parsed.events,
      topology,
      bandwidth,
      edid,
    });

    expect(recipe.trigger).toContain('Resume from sleep');
    expect(recipe.lines).toHaveLength(5);
    expect(recipe.lines[0]).toContain('Kite27-UHD120');
    expect(recipe.lines[1]).toContain('Display supports HDR10');
    expect(recipe.lines[1]).toContain('VRR 48-120 Hz');
    // No starting point was passed in, so no timing is claimed.
    expect(recipe.lines[2]).not.toContain('Fails');
  });
});

describe('values without a basis', () => {
  const failing = SAMPLES.find((s) => s.id === 'frl-fallback').log;
  const derive = (log) => deriveEnrichedAnalysis(analyzeAndValidate(log), log);

  it('does not tell a user with a certified cable to buy one', () => {
    const log = failing.replace(/cable="[^"]*"/, 'cable="Ultra High Speed"');
    const analysis = analyzeAndValidate(log);
    const enriched = deriveEnrichedAnalysis(analysis, log);
    const said = [
      enriched.bandwidth.actionAdvice,
      enriched.topology.cable.summary,
      ...analysis.hits.flatMap((hit) => [...hit.causes, ...hit.repro]),
      ...enriched.hypotheses.map((h) => h.title),
    ].join(' | ');
    expect(said).toContain('second certified cable');
    expect(said).not.toMatch(/not Ultra High Speed certified|Non-Certified|uncertified/i);
  });

  it('does not assume a video mode or a repeat count the log does not give', () => {
    const log = failing
      .split('\n')
      .filter((line) => !line.includes('MODE_REQUEST'))
      .join('\n');
    const { bandwidth, reproRecipe } = derive(log);
    expect(bandwidth.requested).toBeNull();
    expect(bandwidth.actionAdvice).toBeNull();
    expect(reproRecipe.lines[1]).toContain('Video mode: Not in the log');
    expect(reproRecipe.lines.join(' ')).not.toMatch(/3840x2160@60|repeat 5x/);
  });

  it('times the failure from the same starting point as the first failure line', () => {
    const analysis = analyzeAndValidate(failing);
    const { errorLocation, reproRecipe } = deriveEnrichedAnalysis(analysis, failing);
    expect(reproRecipe.lines[2]).toContain(
      `Fails ${errorLocation.trigger.seconds}s after the ${errorLocation.trigger.label}`,
    );
  });
});
