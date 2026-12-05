/**
 * VESA E-EDID 1.4 (128B Base Block) + CTA-861 / HDMI 2.1 HF-VSDB (256B) parser & synthesizer.
 *
 * Key protocol details:
 * - Base block header: 00 FF FF FF FF FF FF 00
 * - Manufacturer ID (bytes 8..9, big-endian): three 5-bit compressed ASCII letters
 * - Product code (bytes 10..11, little-endian)
 * - Preferred Detailed Timing Descriptor (bytes 54..71): pixel clock (10 kHz units) & active HxV
 * - Checksum (byte 127, and byte 255 for extension block): 8-bit sum mod 256 === 0
 * - Max_FRL_Rate lives in HDMI Forum VSDB (HF-VSDB, IEEE OUI C4-5D-D8, stored little-endian D8 5D C4),
 *   NOT in HDMI LLC VSDB (OUI 00-0C-03).
 */

const EDID_HEADER = [0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00];

/** HDMI 2.1 HF-VSDB Max_FRL_Rate code (1..6) -> per-lane rate × lane count */
export const FRL_RATE_BY_CODE = {
  1: '3G×3',
  2: '6G×3',
  3: '6G×4',
  4: '8G×4',
  5: '10G×4',
  6: '12G×4',
};

export const CODE_BY_FRL_RATE = Object.fromEntries(
  Object.entries(FRL_RATE_BY_CODE).map(([code, label]) => [label, Number(code)]),
);

function hexToBytes(hex = '') {
  const cleaned = String(hex ?? '')
    .trim()
    .replace(/^0x/i, '')
    .replace(/\s+/g, '');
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

function parseCtaExtension(bytes, offset = 128) {
  if (bytes.length < offset + 128 || bytes[offset] !== 0x02) {
    return {
      present: false,
      checksumOk: true,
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
  const checksumOk = isBlockChecksumValid(bytes, offset);
  const dtdOffset = bytes[offset + 2];
  const basicAudio = Boolean(bytes[offset + 3] & 0x40);
  const end = dtdOffset >= 4 ? Math.min(offset + dtdOffset, offset + 127) : offset + 4;

  let cursor = offset + 4;
  let maxFrl;
  let maxTmdsClockMhz;
  let cecPhysicalAddress;
  let hfVsdbPresent = false;
  let hdmiVsdbPresent = false;
  const hdr = { hdr10: false, hlg: false };
  let vrr = null;
  let dsc1p2 = false;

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
        hdmiVsdbPresent = true;
        if (len >= 5) {
          const ab = bytes[cursor + 4];
          const cd = bytes[cursor + 5];
          cecPhysicalAddress = `${(ab >> 4) & 0x0f}.${ab & 0x0f}.${(cd >> 4) & 0x0f}.${cd & 0x0f}`;
        }
        if (len >= 7 && bytes[cursor + 7] > 0) {
          const mhz = bytes[cursor + 7] * 5;
          maxTmdsClockMhz = Math.max(maxTmdsClockMhz ?? 0, mhz);
        }
      }

      // HDMI Forum VSDB (HF-VSDB): IEEE OUI C4-5D-D8 stored little-endian as D8 5D C4
      if (o0 === 0xd8 && o1 === 0x5d && o2 === 0xc4) {
        hfVsdbPresent = true;
        if (len >= 5 && bytes[cursor + 5] > 0) {
          const mhz = bytes[cursor + 5] * 5;
          maxTmdsClockMhz = Math.max(maxTmdsClockMhz ?? 0, mhz);
        }
        if (len >= 7) {
          const frlCode = (bytes[cursor + 7] >> 4) & 0x0f;
          if (FRL_RATE_BY_CODE[frlCode]) {
            maxFrl = FRL_RATE_BY_CODE[frlCode];
          }
        }
        if (len >= 10) {
          const vrrMin = bytes[cursor + 9] & 0x3f;
          const vrrMax = (((bytes[cursor + 9] >> 6) & 0x03) << 8) | bytes[cursor + 10];
          if (vrrMax > 0) {
            vrr = { minHz: vrrMin, maxHz: vrrMax };
          }
        }
        if (len >= 11) {
          dsc1p2 = Boolean(bytes[cursor + 11] & 0x80);
        }
      }
    }

    // CTA-861 Extended Tag Block (tag === 7), Extended Tag 0x06 = HDR Static Metadata
    if (tag === 7 && len >= 2 && bytes[cursor + 1] === 0x06) {
      const eotf = bytes[cursor + 2] ?? 0;
      hdr.hdr10 = Boolean(eotf & 0x04);
      hdr.hlg = Boolean(eotf & 0x08);
    }

    cursor += 1 + len;
  }

  return {
    present: true,
    checksumOk,
    maxFrl,
    maxTmdsClockMhz,
    hfVsdbPresent,
    hdmiVsdbPresent,
    basicAudio,
    cecPhysicalAddress,
    hdr,
    vrr,
    dsc1p2,
  };
}

/**
 * Parses a 128-byte (or 256-byte CTA-extended) EDID hex string.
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

  const hasExtensionBytes = bytes.length >= 256;
  const cta = hasExtensionBytes
    ? parseCtaExtension(bytes, 128)
    : {
        present: false,
        checksumOk: extensionCount === 0,
        maxFrl: undefined,
        maxTmdsClockMhz: undefined,
        hfVsdbPresent: false,
        hdmiVsdbPresent: false,
        basicAudio: false,
        hdr: { hdr10: false, hlg: false },
        vrr: null,
        dsc1p2: false,
      };

  const checksumOk = baseChecksumOk && cta.checksumOk;

  const result = {
    validHeader,
    checksumOk,
    baseChecksumOk,
    extensionChecksumOk: cta.checksumOk,
    manufacturer,
    productCode,
    modelName,
    manufactureWeek,
    manufactureYear,
    edidVersion,
    extensionCount,
    preferredTiming,
    basicAudio: Boolean(cta.basicAudio),
    hfVsdbPresent: cta.hfVsdbPresent,
    hdmiVsdbPresent: cta.hdmiVsdbPresent,
    hdr: cta.hdr ?? { hdr10: false, hlg: false },
    vrr: cta.vrr ?? null,
    dsc1p2: Boolean(cta.dsc1p2),
    rawBytes: bytes.length,
  };

  if (cta.maxTmdsClockMhz !== undefined) {
    result.maxTmdsClockMhz = cta.maxTmdsClockMhz;
  }
  if (cta.cecPhysicalAddress !== undefined) {
    result.cecPhysicalAddress = cta.cecPhysicalAddress;
  }
  if (cta.maxFrl !== undefined) {
    result.maxFrl = cta.maxFrl;
  }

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
  cecAddress = '1.0.0.0',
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
  const withHex = (events ?? []).find((e) => e.type === 'EDID_READ' && e.attrs?.edid);
  if (!withHex) return null;
  return parseEdidHex(withHex.attrs.edid);
}
