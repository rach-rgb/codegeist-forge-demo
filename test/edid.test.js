import { parseLog } from '../src/core/analysis/parser';
import { extractEdidFromEvents, parseEdidHex, synthesizeEdidHex } from '../src/core/analysis/edid';

describe('synthesizeEdidHex & parseEdidHex', () => {
  it('synthesizes and parses a valid 256B EDID with CTA-861 HF-VSDB Max_FRL_Rate', () => {
    const hex = synthesizeEdidHex({
      manufacturer: 'ZZX',
      productCode: 0xa270,
      year: 2026,
      week: 14,
      width: 3840,
      height: 2160,
      pixelClockMhz: 594,
      maxFrl: '12G×4',
    });

    expect(hex).toHaveLength(512);
    const parsed = parseEdidHex(hex);
    expect(parsed).toMatchObject({
      validHeader: true,
      checksumOk: true,
      baseChecksumOk: true,
      extensionChecksumOk: true,
      manufacturer: 'ZZX',
      productCode: '0xA270',
      manufactureWeek: 14,
      manufactureYear: 2026,
      edidVersion: '1.4',
      extensionCount: 1,
      preferredTiming: { width: 3840, height: 2160, pixelClockMhz: 594 },
      hdmiVsdbPresent: true,
      hfVsdbPresent: true,
      maxFrl: '12G×4',
      rawBytes: 256,
    });
  });

  it('synthesizes a 128B base-only EDID without maxFrl when maxFrl is null', () => {
    const hex = synthesizeEdidHex({ manufacturer: 'QQA', productCode: 0x1234, maxFrl: null });
    expect(hex).toHaveLength(256);

    const parsed = parseEdidHex(hex);
    expect(parsed.validHeader).toBe(true);
    expect(parsed.checksumOk).toBe(true);
    expect(parsed.manufacturer).toBe('QQA');
    expect(parsed.productCode).toBe('0x1234');
    expect(parsed.hfVsdbPresent).toBe(false);
    expect(parsed.maxFrl).toBeUndefined();
    expect(parsed.rawBytes).toBe(128);
  });

  it('detects base block checksum corruption accurately', () => {
    const corrupted = synthesizeEdidHex({
      manufacturer: 'ZZX',
      maxFrl: null,
      corruptBaseChecksum: true,
    });
    const parsed = parseEdidHex(corrupted);
    expect(parsed.validHeader).toBe(true);
    expect(parsed.baseChecksumOk).toBe(false);
    expect(parsed.checksumOk).toBe(false);
  });

  it('does not read maxFrl from HDMI LLC VSDB (00-0C-03) when HF-VSDB (C4-5D-D8) has rate 0', () => {
    const hex = synthesizeEdidHex({ manufacturer: 'ZZX', maxFrl: 'invalid-rate' });
    const parsed = parseEdidHex(hex);
    expect(parsed.hdmiVsdbPresent).toBe(true);
    expect(parsed.hfVsdbPresent).toBe(true);
    expect(parsed.maxFrl).toBeUndefined();
  });

  it('returns null on malformed or short hex input', () => {
    expect(parseEdidHex('')).toBeNull();
    expect(parseEdidHex('00ffff')).toBeNull();
    expect(parseEdidHex('zzzz')).toBeNull();
  });

  it('extracts and parses EDID from parsed log events', () => {
    const hex = synthesizeEdidHex({ manufacturer: 'XXV', maxFrl: '10G×4' });
    const { events } = parseLog(
      `09:00:01.000 SNK EDID_READ result=OK blocks=2 max_frl=10G edid=${hex}`,
    );
    const edid = extractEdidFromEvents(events);
    expect(edid).not.toBeNull();
    expect(edid.manufacturer).toBe('XXV');
    expect(edid.maxFrl).toBe('10G×4');
    expect(edid.checksumOk).toBe(true);
  });

  it('decodes 0xFC retail modelName, Max TMDS clock, HDR10/HLG, VRR range, and DSC 1.2a', () => {
    const hex = synthesizeEdidHex({
      manufacturer: 'ZZK',
      modelName: 'Kite27-UHD120',
      hdmiMaxTmdsMhz: 600,
      maxFrl: '12G×4',
      hdr10: true,
      hlg: true,
      vrrRange: { minHz: 48, maxHz: 120 },
      dsc1p2: true,
    });
    const parsed = parseEdidHex(hex);
    expect(parsed.checksumOk).toBe(true);
    expect(parsed.modelName).toBe('Kite27-UHD120');
    expect(parsed.maxTmdsClockMhz).toBe(600);
    expect(parsed.hdr).toEqual({ hdr10: true, hlg: true });
    expect(parsed.vrr).toEqual({ minHz: 48, maxHz: 120 });
    expect(parsed.dsc1p2).toBe(true);
  });
});
