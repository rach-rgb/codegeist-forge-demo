import { STAGE_LABELS } from './stages';

/**
 * Pure SVG state-machine diagram generator for HDMI handshake stages.
 * Produces compact, dependency-free SVG markup and utf8/base64 Data URIs.
 */

export const STATUS_PALETTE = {
  ok: {
    badge: 'PASS',
    bg: '#DCFFF1',
    border: '#1F845A',
    text: '#164B35',
    dash: '',
    lozenge: 'success',
  },
  degraded: {
    badge: 'DEGRADED',
    bg: '#FFF7D6',
    border: '#B65C02',
    text: '#5F3811',
    dash: '',
    lozenge: 'moved',
  },
  fail: {
    badge: 'FAIL',
    bg: '#FFECEB',
    border: '#C9372C',
    text: '#5D1F1A',
    dash: '',
    lozenge: 'removed',
  },
  skipped: {
    badge: 'SKIPPED',
    bg: '#F1F2F4',
    border: '#758195',
    text: '#44546F',
    dash: '4 3',
    lozenge: 'default',
  },
  missing: {
    badge: 'NOT REACHED',
    bg: '#F7F8F9',
    border: '#8590A2',
    text: '#626F86',
    dash: '4 3',
    lozenge: 'default',
  },
};

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Builds an SVG string illustrating each handshake stage and its transition state.
 * @param {Array<{ id: string, label?: string, status: string }>} stages
 * @param {{ firstFail?: string|null }} options
 */
export function buildStageDiagramSvg(stages = [], { firstFail = null } = {}) {
  const list = Array.isArray(stages) ? stages : [];
  const boxW = 132;
  const boxH = 58;
  const gap = 28;
  const padX = 12;
  const padY = 12;
  const totalW = Math.max(160, padX * 2 + list.length * boxW + Math.max(0, list.length - 1) * gap);
  const totalH = padY * 2 + boxH;

  const nodes = list.map((stage, idx) => {
    const x = padX + idx * (boxW + gap);
    const y = padY;
    const style = STATUS_PALETTE[stage.status] ?? STATUS_PALETTE.missing;
    const label = STAGE_LABELS[stage.id] ?? stage.label ?? stage.id;
    const isPrimaryFail = firstFail && stage.id === firstFail && stage.status === 'fail';
    const strokeW = isPrimaryFail ? 2.5 : 1.5;
    const dashAttr = style.dash ? ` stroke-dasharray="${style.dash}"` : '';

    const rect = `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="8" fill="${style.bg}" stroke="${style.border}" stroke-width="${strokeW}"${dashAttr} />`;
    const titleText = `<text x="${x + boxW / 2}" y="${y + 24}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="12" font-weight="700" fill="${style.text}">${escapeXml(label)}</text>`;
    const badgeText = `<text x="${x + boxW / 2}" y="${y + 44}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="10" font-weight="600" fill="${style.border}">${escapeXml(style.badge)}</text>`;

    let arrow = '';
    if (idx < list.length - 1) {
      const ax1 = x + boxW + 4;
      const ax2 = x + boxW + gap - 6;
      const ay = y + boxH / 2;
      arrow = `<line x1="${ax1}" y1="${ay}" x2="${ax2}" y2="${ay}" stroke="#758195" stroke-width="1.5" /><polygon points="${ax2},${ay - 4} ${ax2 + 5},${ay} ${ax2},${ay + 4}" fill="#758195" />`;
    }

    return `${rect}${titleText}${badgeText}${arrow}`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="HDMI protocol stage diagram">${nodes.join('')}</svg>`;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    out += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_ALPHABET[triplet & 0x3f] : '=';
  }
  return out;
}

/**
 * Encodes an SVG string as a `data:image/svg+xml` URI (`utf8` or `base64`).
 */
export function toSvgDataUri(svg = '', encoding = 'utf8') {
  const raw = String(svg);
  if (encoding === 'base64') {
    return `data:image/svg+xml;base64,${utf8ToBase64(raw)}`;
  }
  return `data:image/svg+xml;utf8,${encodeURIComponent(raw)}`;
}
