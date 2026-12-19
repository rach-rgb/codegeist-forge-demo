import { CODE_BY_FRL_RATE, DEFAULT_CEC_ADDRESS, FRL_RATE_BY_CODE } from '../constant/hdmi';
import { MAX_EDID_HEX_CHARS } from '../constant/limits';
import { parseLog } from './parser';
import { EVENT } from '../constant/events';
/**
 * VESA E-EDID 1.4 parser & synthesizer: 128B base block plus every announced extension block
 * (CTA-861 with HDMI VSDB / HF-VSDB, DisplayID 1.x / 2.0, block map).
 *
 * Key protocol details:
 * - Base block header: 00 FF FF FF FF FF FF 00
 * - Manufacturer ID (bytes 8..9, big-endian): three 5-bit compressed ASCII letters
 * - Product code (bytes 10..11, little-endian)
 * - Preferred Detailed Timing Descriptor (bytes 54..71): pixel clock (10 kHz units) & active HxV
 * - Byte 126: number of extension blocks that follow
 * - Checksum (last byte of every 128B block): 8-bit sum mod 256 === 0
 * - Max_FRL_Rate lives in HDMI Forum VSDB (HF-VSDB, IEEE OUI C4-5D-D8, stored little-endian D8 5D C4),
 *   NOT in HDMI LLC VSDB (OUI 00-0C-03).
 * - A DisplayID extension carries CTA-861 data blocks inside its CTA DisplayID data block (0x81).
 */

const EDID_HEADER = [0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00];
/** 확장 블록 첫 바이트(태그) */
const EXT_TAG = { CTA: 0x02, DISPLAYID: 0x70, BLOCK_MAP: 0xf0 };
/** DisplayID 안에 CTA-861 데이터 블록을 그대로 싣는 블록 (DisplayID 1.3 / 2.0 공통) */
const DISPLAYID_CTA_BLOCK = 0x81;
/** DisplayID 섹션 머리(태그 다음 4바이트: 버전, 길이, 제품 종류, 확장 수) 뒤에서 데이터 블록이 시작합니다. */
const DISPLAYID_DATA_START = 5;

/** 확장 블록 종류 이름 */
export const EXTENSION_KIND = {
  CTA: 'CTA-861',
  DISPLAYID: 'DisplayID',
  BLOCK_MAP: 'Block map',
  UNKNOWN: 'Unknown',
};

/** 공백·줄바꿈·쉼표·콜론과 바이트마다 붙은 0x 는 무시합니다 (도구마다 덤프 모양이 다릅니다). */
function hexToBytes(hex = '') {
  const raw = String(hex ?? '');
  // 한도를 넘는 입력은 정리하기 전에 버립니다 (화면·Rovo·머리줄 경로 모두 여기를 지납니다).
  if (raw.length > MAX_EDID_HEX_CHARS) return null;
  const cleaned = raw.replace(/0x/gi, '').replace(/[\s,:]+/g, '');
  if (!cleaned || cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    return null;
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes[i / 2] = parseInt(cleaned.slice(i, i + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function encodeManufacturerId(code = 'ZZX') {
  const upper = String(code).toUpperCase().padEnd(3, 'X').slice(0, 3);
  const c1 = Math.max(1, Math.min(26, upper.charCodeAt(0) - 64));
  const c2 = Math.max(1, Math.min(26, upper.charCodeAt(1) - 64));
  const c3 = Math.max(1, Math.min(26, upper.charCodeAt(2) - 64));
  const word = (c1 << 10) | (c2 << 5) | c3;
  return [(word >> 8) & 0xff, word & 0xff];
}

function decodeManufacturerId(b8, b9) {
  const word = (b8 << 8) | b9;
  const codes = [(word >> 10) & 0x1f, (word >> 5) & 0x1f, word & 0x1f];
  if (codes.some((c) => c < 1 || c > 26)) return 'UNK';
  return codes.map((c) => String.fromCharCode(64 + c)).join('');
}

function blockChecksumByte(bytes, offset = 0) {
  let sum = 0;
  for (let i = offset; i < offset + 127; i += 1) {
    sum = (sum + bytes[i]) & 0xff;
  }
  return (256 - sum) & 0xff;
}

function isBlockChecksumValid(bytes, offset = 0) {
  let sum = 0;
  for (let i = offset; i < offset + 128; i += 1) {
    sum = (sum + bytes[i]) & 0xff;
  }
  return sum === 0;
}

function parseMonitorName(bytes) {
  for (const offset of [54, 72, 90, 108]) {
    if (
      bytes[offset] === 0x00 &&
      bytes[offset + 1] === 0x00 &&
      bytes[offset + 2] === 0x00 &&
      bytes[offset + 3] === 0xfc
    ) {
      let name = '';
      for (let i = offset + 5; i < offset + 18; i += 1) {
        const ch = bytes[i];
        if (ch === 0x0a || ch === 0x00) break;
        if (ch >= 0x20 && ch <= 0x7e) name += String.fromCharCode(ch);
      }
      const trimmed = name.trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

function parsePreferredTiming(bytes) {
  const rawClock = bytes[54] | (bytes[55] << 8);
  if (rawClock === 0) return null;
  const width = bytes[56] | (((bytes[58] >> 4) & 0x0f) << 8);
  const height = bytes[59] | (((bytes[61] >> 4) & 0x0f) << 8);
  const pixelClockMhz = Number(((rawClock * 10) / 1000).toFixed(2));
  return { width, height, pixelClockMhz };
}

function emptyFeatures() {
  return {
    maxFrl: undefined,
    maxTmdsClockMhz: undefined,
    hfVsdbPresent: false,
    hdmiVsdbPresent: false,
    basicAudio: false,
    cecPhysicalAddress: undefined,
    hdr: { hdr10: false, hlg: false },
    vrr: null,
    dsc1p2: false,
  };
}

/**
 * CTA-861 데이터 블록 묶음(start..end)을 읽어 features 에 합칩니다.
 * 블록이 여러 확장에 나뉘어 있어도 먼저 나온 값을 지키고, 있음/없음 값은 OR 로 합칩니다.
 */
function readCtaDataBlocks(bytes, start, end, features) {
  const f = features;
  let cursor = start;
  while (cursor < end) {
    const header = bytes[cursor];
    const tag = (header >> 5) & 0x07;
    const len = header & 0x1f;
    if (cursor + 1 + len > end) break;

    if (tag === 3 && len >= 3) {
      const o0 = bytes[cursor + 1];
      const o1 = bytes[cursor + 2];
      const o2 = bytes[cursor + 3];

      // HDMI LLC VSDB: IEEE OUI 00-0C-03 stored little-endian as 03 0C 00
      if (o0 === 0x03 && o1 === 0x0c && o2 === 0x00) {
        f.hdmiVsdbPresent = true;
        if (len >= 5 && f.cecPhysicalAddress === undefined) {
          const ab = bytes[cursor + 4];
          const cd = bytes[cursor + 5];
          f.cecPhysicalAddress = `${(ab >> 4) & 0x0f}.${ab & 0x0f}.${(cd >> 4) & 0x0f}.${cd & 0x0f}`;
        }
        if (len >= 7 && bytes[cursor + 7] > 0) {
          f.maxTmdsClockMhz = Math.max(f.maxTmdsClockMhz ?? 0, bytes[cursor + 7] * 5);
        }
      }

      // HDMI Forum VSDB (HF-VSDB): IEEE OUI C4-5D-D8 stored little-endian as D8 5D C4
      if (o0 === 0xd8 && o1 === 0x5d && o2 === 0xc4) {
        f.hfVsdbPresent = true;
        if (len >= 5 && bytes[cursor + 5] > 0) {
          f.maxTmdsClockMhz = Math.max(f.maxTmdsClockMhz ?? 0, bytes[cursor + 5] * 5);
        }
        if (len >= 7 && f.maxFrl === undefined) {
          const frlCode = (bytes[cursor + 7] >> 4) & 0x0f;
          if (FRL_RATE_BY_CODE[frlCode]) f.maxFrl = FRL_RATE_BY_CODE[frlCode];
        }
        if (len >= 10 && !f.vrr) {
          const vrrMin = bytes[cursor + 9] & 0x3f;
          const vrrMax = (((bytes[cursor + 9] >> 6) & 0x03) << 8) | bytes[cursor + 10];
          if (vrrMax > 0) f.vrr = { minHz: vrrMin, maxHz: vrrMax };
        }
        if (len >= 11 && bytes[cursor + 11] & 0x80) f.dsc1p2 = true;
      }
    }

    // CTA-861 Extended Tag Block (tag === 7), Extended Tag 0x06 = HDR Static Metadata
    if (tag === 7 && len >= 2 && bytes[cursor + 1] === 0x06) {
      const eotf = bytes[cursor + 2] ?? 0;
      if (eotf & 0x04) f.hdr.hdr10 = true;
      if (eotf & 0x08) f.hdr.hlg = true;
    }

    cursor += 1 + len;
  }
}

/** CTA-861 확장 블록 하나 */
function readCtaBlock(bytes, offset, features) {
  if (bytes[offset + 3] & 0x40) features.basicAudio = true;
  const dtdOffset = bytes[offset + 2];
  const end = dtdOffset >= 4 ? Math.min(offset + dtdOffset, offset + 127) : offset + 4;
  readCtaDataBlocks(bytes, offset + 4, end, features);
}

/**
 * DisplayID 확장 블록 하나. HDMI 기능은 CTA 데이터 블록(0x81) 안에 있을 때만 읽습니다.
 * @returns {string} "DisplayID 2.0" 처럼 버전을 붙인 이름
 */
function readDisplayIdBlock(bytes, offset, features) {
  const version = bytes[offset + 1];
  const start = offset + DISPLAYID_DATA_START;
  const end = Math.min(start + bytes[offset + 2], offset + 127);
  let cursor = start;
  while (cursor + 3 <= end) {
    const tag = bytes[cursor];
    const len = bytes[cursor + 2];
    if (cursor + 3 + len > end) break;
    if (tag === DISPLAYID_CTA_BLOCK)
      readCtaDataBlocks(bytes, cursor + 3, cursor + 3 + len, features);
    cursor += 3 + len;
  }
  return `${EXTENSION_KIND.DISPLAYID} ${(version >> 4) & 0x0f}.${version & 0x0f}`;
}

/** 확장 블록을 모두 읽습니다. 덤프가 extensionCount 보다 짧으면 빠진 블록 수를 셉니다. */
function readExtensions(bytes, extensionCount) {
  const features = emptyFeatures();
  const blocksInDump = Math.floor(bytes.length / 128) - 1;
  const extensions = [];
  for (let index = 1; index <= Math.min(extensionCount, blocksInDump); index += 1) {
    const offset = index * 128;
    const tag = bytes[offset];
    let kind = EXTENSION_KIND.UNKNOWN;
    if (tag === EXT_TAG.CTA) {
      readCtaBlock(bytes, offset, features);
      kind = EXTENSION_KIND.CTA;
    } else if (tag === EXT_TAG.DISPLAYID) {
      kind = readDisplayIdBlock(bytes, offset, features);
    } else if (tag === EXT_TAG.BLOCK_MAP) {
      kind = EXTENSION_KIND.BLOCK_MAP;
    }
    extensions.push({ index, kind, checksumOk: isBlockChecksumValid(bytes, offset) });
  }
  return {
    features,
    extensions,
    missingExtensionBlocks: Math.max(0, extensionCount - blocksInDump),
  };
}

/**
 * Parses an EDID hex string: the 128-byte base block plus every extension block the base block
 * announces (CTA-861, DisplayID 1.x / 2.0, block map), so 256B, 384B and 512B dumps all work.
 * Spaces, line breaks, commas, colons and 0x prefixes are ignored.
 * Returns null if the input is not valid hexadecimal or shorter than 128 bytes.
 */
export function parseEdidHex(hex = '') {
  const bytes = hexToBytes(hex);
  if (!bytes || bytes.length < 128) return null;

  const validHeader = EDID_HEADER.every((v, idx) => bytes[idx] === v);
  const baseChecksumOk = isBlockChecksumValid(bytes, 0);
  const manufacturer = decodeManufacturerId(bytes[8], bytes[9]);
  const productNum = bytes[10] | (bytes[11] << 8);
  const productCode = `0x${productNum.toString(16).toUpperCase().padStart(4, '0')}`;
  const manufactureWeek = bytes[16];
  const manufactureYear = 1990 + bytes[17];
  const edidVersion = `${bytes[18]}.${bytes[19]}`;
  const extensionCount = bytes[126];
  const preferredTiming = parsePreferredTiming(bytes);
  const modelName = parseMonitorName(bytes);

  const { features, extensions, missingExtensionBlocks } = readExtensions(bytes, extensionCount);
  const extensionChecksumOk = missingExtensionBlocks === 0 && extensions.every((e) => e.checksumOk);

  const result = {
    validHeader,
    checksumOk: baseChecksumOk && extensionChecksumOk,
    baseChecksumOk,
    extensionChecksumOk,
    manufacturer,
    productCode,
    modelName,
    manufactureWeek,
    manufactureYear,
    edidVersion,
    extensionCount,
    extensions,
    missingExtensionBlocks,
    preferredTiming,
    basicAudio: features.basicAudio,
    hfVsdbPresent: features.hfVsdbPresent,
    hdmiVsdbPresent: features.hdmiVsdbPresent,
    hdr: features.hdr,
    vrr: features.vrr,
    dsc1p2: features.dsc1p2,
    rawBytes: bytes.length,
  };

  if (features.maxTmdsClockMhz !== undefined) result.maxTmdsClockMhz = features.maxTmdsClockMhz;
  if (features.cecPhysicalAddress !== undefined)
    result.cecPhysicalAddress = features.cecPhysicalAddress;
  if (features.maxFrl !== undefined) result.maxFrl = features.maxFrl;

  return result;
}

/**
 * Synthesizes a deterministic 128B or 256B EDID hex string using fictional PNP IDs.
 * @param {object} options
 * @param {string} [options.manufacturer='ZZX'] Fictional 3-letter ID (not colliding with real vendor IDs)
 * @param {number} [options.productCode=0xA270]
 * @param {number} [options.year=2026]
 * @param {number} [options.week=12]
 * @param {number} [options.width=3840]
 * @param {number} [options.height=2160]
 * @param {number} [options.pixelClockMhz=594]
 * @param {string|null} [options.maxFrl='12G×4'] Set null to omit CTA HF-VSDB extension (128B only)
 * @param {boolean} [options.corruptBaseChecksum=false]
 * @param {boolean} [options.corruptExtensionChecksum=false]
 */
export function synthesizeEdidHex({
  manufacturer = 'ZZX',
  productCode = 0xa270,
  modelName = null,
  year = 2026,
  week = 12,
  width = 3840,
  height = 2160,
  pixelClockMhz = 594,
  maxFrl = '12G×4',
  hdmiMaxTmdsMhz = null,
  hdr10 = false,
  hlg = false,
  vrrRange = null,
  dsc1p2 = false,
  cecAddress = DEFAULT_CEC_ADDRESS,
  basicAudio = true,
  corruptBaseChecksum = false,
  corruptExtensionChecksum = false,
} = {}) {
  const includeExtension = Boolean(maxFrl || hdmiMaxTmdsMhz || hdr10 || hlg || vrrRange || dsc1p2);
  const bytes = new Uint8Array(includeExtension ? 256 : 128);

  EDID_HEADER.forEach((v, idx) => {
    bytes[idx] = v;
  });

  const [m0, m1] = encodeManufacturerId(manufacturer);
  bytes[8] = m0;
  bytes[9] = m1;
  bytes[10] = productCode & 0xff;
  bytes[11] = (productCode >> 8) & 0xff;
  bytes[12] = 0x42;
  bytes[13] = 0x10;
  bytes[14] = 0x00;
  bytes[15] = 0x00;
  bytes[16] = Math.max(1, Math.min(53, week));
  bytes[17] = Math.max(0, year - 1990);
  bytes[18] = 1;
  bytes[19] = 4; // EDID 1.4
  bytes[20] = 0xa5; // Digital input, 8bpc, HDMI-a interface

  // Preferred Detailed Timing Descriptor at bytes 54..71
  const clock10kHz = Math.round(pixelClockMhz * 100);
  bytes[54] = clock10kHz & 0xff;
  bytes[55] = (clock10kHz >> 8) & 0xff;
  bytes[56] = width & 0xff;
  bytes[57] = 0x30; // H-blanking low bits
  bytes[58] = ((width >> 8) & 0x0f) << 4;
  bytes[59] = height & 0xff;
  bytes[60] = 0x2d; // V-blanking low bits
  bytes[61] = ((height >> 8) & 0x0f) << 4;

  // Optional Display Product Name descriptor (Tag 0xFC) in descriptor slot 2 (bytes 72..89)
  if (modelName) {
    const cleanName = String(modelName).slice(0, 13);
    bytes[72] = 0x00;
    bytes[73] = 0x00;
    bytes[74] = 0x00;
    bytes[75] = 0xfc;
    bytes[76] = 0x00;
    for (let i = 0; i < 13; i += 1) {
      if (i < cleanName.length) bytes[77 + i] = cleanName.charCodeAt(i) & 0x7f;
      else if (i === cleanName.length) bytes[77 + i] = 0x0a;
      else bytes[77 + i] = 0x20;
    }
  }

  bytes[126] = includeExtension ? 1 : 0;
  bytes[127] = blockChecksumByte(bytes, 0);
  if (corruptBaseChecksum) {
    bytes[127] = (bytes[127] ^ 0x55) & 0xff;
  }

  if (includeExtension) {
    const ext = 128;
    const frlCode = CODE_BY_FRL_RATE[maxFrl] ?? 0;

    const cecParts = String(cecAddress)
      .split('.')
      .map((n) => Math.max(0, Math.min(15, Number(n) || 0)));
    const cecAb = ((cecParts[0] ?? 1) << 4) | (cecParts[1] ?? 0);
    const cecCd = ((cecParts[2] ?? 0) << 4) | (cecParts[3] ?? 0);

    bytes[ext + 0] = 0x02; // CTA-861 tag
    bytes[ext + 1] = 0x03; // Revision 3
    bytes[ext + 3] = basicAudio ? 0x40 : 0x00;

    let pos = ext + 4;

    // Block 1: HDMI LLC VSDB (OUI 00-0C-03 -> 03 0C 00 + 2B CEC + optional Max_TMDS_Clock)
    const llcTmdsByte = hdmiMaxTmdsMhz ? Math.min(255, Math.round(hdmiMaxTmdsMhz / 5)) : 0;
    const llcLen = llcTmdsByte > 0 ? 7 : 5;
    bytes[pos++] = (3 << 5) | llcLen;
    bytes[pos++] = 0x03;
    bytes[pos++] = 0x0c;
    bytes[pos++] = 0x00;
    bytes[pos++] = cecAb;
    bytes[pos++] = cecCd;
    if (llcTmdsByte > 0) {
      bytes[pos++] = 0x00; // latency / content flags byte
      bytes[pos++] = llcTmdsByte;
    }

    // Block 2: HDMI Forum VSDB (OUI C4-5D-D8 -> D8 5D C4)
    if (maxFrl || vrrRange || dsc1p2) {
      const hasVrr = Boolean(vrrRange && vrrRange.maxHz > 0);
      const hfLen = dsc1p2 ? 11 : hasVrr ? 10 : 7;
      const hfTmdsByte = Math.min(255, Math.round((hdmiMaxTmdsMhz ?? 600) / 5));
      bytes[pos++] = (3 << 5) | hfLen;
      bytes[pos++] = 0xd8;
      bytes[pos++] = 0x5d;
      bytes[pos++] = 0xc4;
      bytes[pos++] = 0x01; // HF-VSDB version 1
      bytes[pos++] = hfTmdsByte;
      bytes[pos++] = 0x80; // SCDC_Present = 1
      bytes[pos++] = (frlCode & 0x0f) << 4;
      if (hfLen >= 10) {
        const vMin = Math.max(0, Math.min(63, vrrRange?.minHz ?? 0));
        const vMax = Math.max(0, Math.min(1023, vrrRange?.maxHz ?? 0));
        bytes[pos++] = 0x00; // byte 8 flags
        bytes[pos++] = ((vMax >> 8) << 6) | vMin;
        bytes[pos++] = vMax & 0xff;
      }
      if (hfLen >= 11) {
        bytes[pos++] = dsc1p2 ? 0x80 : 0x00;
      }
    }

    // Block 3: CTA-861 HDR Static Metadata Data Block (Extended Tag 0x06)
    if (hdr10 || hlg) {
      const eotf = (hdr10 ? 0x04 : 0) | (hlg ? 0x08 : 0);
      bytes[pos++] = (7 << 5) | 3;
      bytes[pos++] = 0x06;
      bytes[pos++] = eotf;
      bytes[pos++] = 0x01; // Traditional gamma / static metadata type 1
    }

    bytes[ext + 2] = pos - ext; // DTD offset right after data blocks

    bytes[ext + 127] = blockChecksumByte(bytes, ext);
    if (corruptExtensionChecksum) {
      bytes[ext + 127] = (bytes[ext + 127] ^ 0x33) & 0xff;
    }
  }

  return bytesToHex(bytes);
}

/**
 * Finds the first EDID_READ event with an `edid=<hex>` attribute and parses it.
 */
export function extractEdidFromEvents(events = []) {
  const withHex = (events ?? []).find((e) => e.type === EVENT.EDID_READ && e.attrs?.edid);
  if (!withHex) return null;
  return parseEdidHex(withHex.attrs.edid);
}

/** EDID 기본 블록 하나(128바이트)의 hex 글자 수. 이보다 짧은 hex 덩어리는 EDID 로 보지 않습니다. */
const EDID_BLOCK_HEX_CHARS = 256;
/** hex 바이트만 있는 줄 (공백·쉼표·콜론·0x 접두어 허용) */
const HEX_LINE = /^(?:(?:0x)?[0-9a-f]{2}[\s,:]*)+$/i;

/**
 * 로그 대신 EDID 만 넣은 입력인지 봅니다: hex 바이트만 있는 블록, 또는 이벤트 줄 없이 "# edid=<hex>" 머리줄만 있는 입력.
 * 화면과 Rovo 가 같은 기준으로 EDID 단독 점검으로 넘깁니다.
 * @returns {string|null} EDID hex (해석 전), 아니면 null
 */
export function edidOnlyHex(text = '') {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  if (lines.every((line) => HEX_LINE.test(line))) {
    const hex = lines.join(' ');
    return hex.replace(/0x|[^0-9a-f]/gi, '').length >= EDID_BLOCK_HEX_CHARS ? hex : null;
  }
  const { header, events, unknownLines } = parseLog(text);
  return events.length === 0 && unknownLines.length === 0 && header.edid ? header.edid : null;
}

/**
 * 로그 머리줄의 기기 정보(PC·디스플레이 사양). EDID 는 따로 해석하므로 뺍니다. EDID 단독 점검 화면에 같이 보여 줍니다.
 * @returns {Object<string, string>} 없으면 빈 객체
 */
export function headerSpecs(text = '') {
  const specs = { ...parseLog(text).header };
  delete specs.edid;
  return specs;
}

/**
 * 설명 문장과 섞인 글에서 hex 바이트만 있는 줄이 이어진 첫 덩어리 중 EDID 한 블록(128바이트) 이상인 것을 찾습니다.
 * @returns {string|null} EDID hex (해석 전), 아니면 null
 */
export function findEdidHexBlock(text = '') {
  let run = [];
  const hexOf = (lines) => lines.join(' ');
  const longEnough = (lines) =>
    hexOf(lines).replace(/0x|[^0-9a-f]/gi, '').length >= EDID_BLOCK_HEX_CHARS;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line && HEX_LINE.test(line)) {
      run.push(line);
      continue;
    }
    if (longEnough(run)) return hexOf(run);
    run = [];
  }
  return longEnough(run) ? hexOf(run) : null;
}
