import { parseLog } from '../src/core/analysis/parser';
import {
  edidOnlyHex,
  EXTENSION_KIND,
  extractEdidFromEvents,
  parseEdidHex,
  synthesizeEdidHex,
} from '../src/core/analysis/edid';
import { CODE_BY_FRL_RATE } from '../src/core/constant/hdmi';

const toBytes = (hex) =>
  Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.substr(i * 2, 2), 16));
const toHex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
const sum = (bytes, from, to) => bytes.slice(from, to).reduce((a, b) => a + b, 0) & 0xff;
const sealBlock = (block) => {
  block[127] = (256 - sum(block, 0, 127)) & 0xff;
  return block;
};

/** HF-VSDB (12G×4, 600 MHz, VRR 48-144, DSC) 를 CTA 데이터 블록 바이트로 */
const hfVsdb = () => [
  (3 << 5) | 11,
  0xd8,
  0x5d,
  0xc4,
  0x01,
  120,
  0x80,
  CODE_BY_FRL_RATE['12G×4'] << 4,
  0x00,
  48,
  144,
  0x80,
];

/** HF-VSDB 를 CTA DisplayID 데이터 블록(0x81)에 실은 DisplayID 2.0 확장 블록 */
function displayIdBlock(ctaDataBlocks) {
  const block = new Array(128).fill(0);
  const payload = [0x81, 0x00, ctaDataBlocks.length, ...ctaDataBlocks];
  block[0] = 0x70;
  block[1] = 0x20;
  block[2] = payload.length;
  block[3] = 0x03;
  payload.forEach((v, i) => {
    block[5 + i] = v;
  });
  block[5 + payload.length] = (256 - sum(block, 1, 5 + payload.length)) & 0xff;
  return sealBlock(block);
}

/** 기본 블록 뒤에 확장 블록을 덧붙이고 확장 수와 기본 블록 체크섬을 고칩니다. */
function withExtensions(baseHex, extensionBlocks, { announce } = {}) {
  const base = toBytes(baseHex).slice(0, 128);
  base[126] = announce ?? extensionBlocks.length;
  sealBlock(base);
  return toHex([...base, ...extensionBlocks.flat()]);
}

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

describe('parseEdidHex with more than one extension block', () => {
  const ctaHdrOnly = () =>
    toBytes(synthesizeEdidHex({ manufacturer: 'ZZK', maxFrl: null, hdr10: true })).slice(128);

  it('reads HF-VSDB from a DisplayID 2.0 block after a CTA block (384B)', () => {
    const hex = withExtensions(synthesizeEdidHex({ modelName: 'Heron65', maxFrl: null }), [
      ctaHdrOnly(),
      displayIdBlock(hfVsdb()),
    ]);
    const parsed = parseEdidHex(hex);

    expect(parsed).toMatchObject({
      rawBytes: 384,
      extensionCount: 2,
      checksumOk: true,
      modelName: 'Heron65',
      maxFrl: '12G×4',
      maxTmdsClockMhz: 600,
      hfVsdbPresent: true,
      hdr: { hdr10: true, hlg: false },
      vrr: { minHz: 48, maxHz: 144 },
      dsc1p2: true,
      missingExtensionBlocks: 0,
    });
    expect(parsed.extensions).toEqual([
      { index: 1, kind: EXTENSION_KIND.CTA, checksumOk: true },
      { index: 2, kind: 'DisplayID 2.0', checksumOk: true },
    ]);
  });

  it('reads HDMI features when DisplayID comes first and merges two CTA blocks (512B)', () => {
    const hex = withExtensions(synthesizeEdidHex({ maxFrl: null }), [
      displayIdBlock(hfVsdb()),
      ctaHdrOnly(),
      ctaHdrOnly(),
    ]);
    const parsed = parseEdidHex(hex);
    expect(parsed.rawBytes).toBe(512);
    expect(parsed.checksumOk).toBe(true);
    expect(parsed.maxFrl).toBe('12G×4');
    expect(parsed.hdr.hdr10).toBe(true);
    expect(parsed.extensions.map((e) => e.kind)).toEqual([
      'DisplayID 2.0',
      EXTENSION_KIND.CTA,
      EXTENSION_KIND.CTA,
    ]);
  });

  it('checks the checksum of every extension block, not only the first', () => {
    const bad = displayIdBlock(hfVsdb());
    bad[127] ^= 0x33;
    const parsed = parseEdidHex(
      withExtensions(synthesizeEdidHex({ maxFrl: null }), [ctaHdrOnly(), bad]),
    );
    expect(parsed.baseChecksumOk).toBe(true);
    expect(parsed.extensionChecksumOk).toBe(false);
    expect(parsed.checksumOk).toBe(false);
    expect(parsed.extensions[0].checksumOk).toBe(true);
    expect(parsed.extensions[1].checksumOk).toBe(false);
  });

  it('counts extension blocks the base block announces but the dump does not contain', () => {
    const parsed = parseEdidHex(
      withExtensions(synthesizeEdidHex({ maxFrl: null }), [ctaHdrOnly()], { announce: 3 }),
    );
    expect(parsed.extensions).toHaveLength(1);
    expect(parsed.missingExtensionBlocks).toBe(2);
    expect(parsed.checksumOk).toBe(false);
  });

  it('ignores spaces, line breaks, commas and 0x prefixes in the dump', () => {
    const hex = synthesizeEdidHex({ manufacturer: 'ZZX', maxFrl: '10G×4' });
    const pairs = hex.match(/../g);
    const messy = `${pairs
      .slice(0, 64)
      .map((p) => `0x${p}`)
      .join(', ')}\n${pairs.slice(64).join(' ')}`;
    expect(parseEdidHex(messy)).toMatchObject({ checksumOk: true, maxFrl: '10G×4' });
  });
});

describe('edidOnlyHex (로그 대신 EDID 만 넣은 입력)', () => {
  const hex = synthesizeEdidHex();
  it('hex 바이트만 있는 블록(여러 줄, 공백, 0x 접두어)을 알아본다', () => {
    expect(edidOnlyHex(hex)).toBe(hex);
    const spaced = hex.match(/.{2}/g).map((b) => `0x${b}`);
    const lines = [spaced.slice(0, 64).join(' '), spaced.slice(64).join(' ')].join('\n');
    expect(parseEdidHex(edidOnlyHex(lines))).toMatchObject({ checksumOk: true });
  });

  it('이벤트 줄 없이 "# edid=" 머리줄만 있으면 그 값을 돌려준다', () => {
    expect(edidOnlyHex(`# sink=Monitor-X edid=${hex}`)).toBe(hex);
  });

  it('이벤트 줄이 있는 로그, 짧은 hex, 빈 입력은 EDID 단독이 아니다', () => {
    expect(edidOnlyHex(`# edid=${hex}\n09:00:00.000 SNK HPD state=HIGH`)).toBeNull();
    expect(edidOnlyHex('00ff12')).toBeNull();
    expect(edidOnlyHex('  ')).toBeNull();
  });
});
