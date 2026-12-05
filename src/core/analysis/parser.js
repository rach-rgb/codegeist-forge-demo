/**
 * HDMI 로그 파서.
 *
 * 형식 (한 줄에 이벤트 하나):
 *   # key=value key="공백 있는 값"      ← 머리줄: 기기 정보
 *   HH:MM:SS.mmm SRC|SNK EVENT key=value ...
 *
 * SRC = 소스(PC·콘솔), SNK = 싱크(모니터·TV). 시각은 이미 한 기준으로 맞춰져 있다고 가정합니다.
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

const EVENT_LINE =
  /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?\s+(SRC|SNK)\s+([A-Z][A-Z0-9_]*)\s*(.*)$/;
/** 소스·싱크 머리줄에 같이 나오는 키. 덮어쓰지 않도록 source_fw, sink_fw 처럼 저장합니다. */
const ROLE_SCOPED_KEYS = ['fw', 'model'];
const ROLES = ['source', 'sink'];

const ATTR = /([A-Za-z_][\w-]*)=("([^"]*)"|\S+)/g;

/** `a=1 b="x y"` 를 { a: '1', b: 'x y' } 로 바꿉니다. */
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
 * 로그 텍스트를 { header, events, unknownLines } 로 나눕니다.
 * events[].line 은 원본의 1부터 시작하는 줄 번호입니다.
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
