/**
 * HDMI log parser.
 *
 * Format (one event per line):
 *   # key=value key="value with spaces"   ← header line: device info
 *   HH:MM:SS.mmm SRC|SNK EVENT key=value ...
 *
 * SRC = source (PC, console), SNK = sink (monitor, TV). Timestamps are assumed to share one clock.
 */

export const KNOWN_EVENTS = [
  'RESUME',
  'HPD',
  'EDID_READ',
  'MODE_REQUEST',
  'FRL_TRAIN',
  'TMDS_FALLBACK',
  'HDCP_AUTH',
  'VIDEO',
  'ERROR',
];

export const MAX_LOG_CHARS = 100000;

const EVENT_LINE = /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?\s+(SRC|SNK)\s+([A-Z][A-Z0-9_]*)\s*(.*)$/;
/** Keys that appear in both the source and sink header lines. Stored as source_fw, sink_fw so neither overwrites the other. */
const ROLE_SCOPED_KEYS = ['fw', 'model'];
const ROLES = ['source', 'sink'];

const ATTR = /([A-Za-z_][\w-]*)=("([^"]*)"|\S+)/g;

/** Turns `a=1 b="x y"` into { a: '1', b: 'x y' }. */
export function parseAttrs(text = '') {
  const attrs = {};
  for (const match of text.matchAll(ATTR)) {
    attrs[match[1].toLowerCase()] = match[3] ?? match[2];
  }
  return attrs;
}

function toMs(h, m, s, frac = '0') {
  const ms = Number(frac.padEnd(3, '0'));
  return ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + ms;
}

/**
 * Splits log text into { header, events, unknownLines }.
 * events[].line is the 1-based line number in the original text.
 */
export function parseLog(text = '') {
  const header = {};
  const events = [];
  const unknownLines = [];

  String(text)
    .slice(0, MAX_LOG_CHARS)
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = index + 1;
      const trimmed = raw.trim();
      if (!trimmed) return;

      if (trimmed.startsWith('#')) {
        const attrs = parseAttrs(trimmed.slice(1));
        const role = ROLES.find((r) => r in attrs);
        for (const [key, value] of Object.entries(attrs)) {
          const scoped = role && ROLE_SCOPED_KEYS.includes(key);
          header[scoped ? `${role}_${key}` : key] = value;
        }
        return;
      }

      const match = trimmed.match(EVENT_LINE);
      if (!match || !KNOWN_EVENTS.includes(match[6])) {
        unknownLines.push(line);
        return;
      }

      const [, h, m, s, frac, source, type, rest] = match;
      events.push({
        line,
        timeMs: toMs(h, m, s, frac),
        time: `${h.padStart(2, '0')}:${m}:${s}${frac ? `.${frac}` : ''}`,
        source,
        type,
        attrs: parseAttrs(rest),
        raw: trimmed,
      });
    });

  return { header, events, unknownLines };
}
