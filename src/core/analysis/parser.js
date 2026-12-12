import { CAPTURE } from '../constant/stages';
import { MAX_LOG_CHARS } from '../constant/limits';

/**
 * HDMI 로그 파서.
 *
 * 형식 (한 줄에 이벤트 하나):
 *   # key=value key="공백 있는 값"      ← 머리줄: 기기 정보
 *   HH:MM:SS.mmm SRC|SNK EVENT key=value ...
 *
 * SRC = 소스(PC·콘솔), SNK = 싱크(모니터·TV). 시각은 이미 한 기준으로 맞춰져 있다고 가정합니다.
 */

const KNOWN_EVENTS = [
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

const DAY_MS = 24 * 60 * 60 * 1000;

const EVENT_LINE =
  /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?\s+(SRC|SNK)\s+([A-Z][A-Z0-9_]*)\s*(.*)$/;
/** 소스·싱크 머리줄에 같이 나오는 키. 덮어쓰지 않도록 source_fw, sink_fw 처럼 저장합니다. */
const ROLE_SCOPED_KEYS = ['fw', 'model'];
const ROLES = ['source', 'sink'];

const ATTR = /([A-Za-z_][\w-]*)=("([^"]*)"|\S+)/g;
/** 머리줄: "#" 다음에 key=value 가 하나 이상 */
const HEADER_LINE = /^#\s*[A-Za-z_][\w-]*=/;

/** 한 줄로 뭉개진 로그에서 이벤트가 시작하는 자리 (시각 + SRC|SNK) */
const FLATTENED_EVENT_START = /\s+(?=\d{1,2}:\d{2}:\d{2}(?:\.\d{1,3})?\s+(?:SRC|SNK)\s)/g;
/** 한 줄로 뭉개진 로그에서 머리줄이 시작하는 자리 ("# key=") */
const FLATTENED_HEADER_START = /\s+(?=#\s*[A-Za-z_][\w-]*=)/g;

/**
 * 줄바꿈이 사라진 로그(채팅·LLM 도구 입력에서 흔함)를 한 줄에 이벤트 하나로 되돌립니다.
 * 이미 여러 줄이거나 이벤트 시작이 두 번 미만이면 그대로 돌려줍니다.
 */
export function restoreLineBreaks(text = '') {
  const value = String(text);
  if (value.includes('\n')) return value;
  const starts = value.match(/\d{1,2}:\d{2}:\d{2}(?:\.\d{1,3})?\s+(?:SRC|SNK)\s/g) ?? [];
  if (starts.length < 2) return value;
  return value.replace(FLATTENED_HEADER_START, '\n').replace(FLATTENED_EVENT_START, '\n').trim();
}

/**
 * 글 속에서 로그로 읽을 수 있는 줄(머리줄, 알려진 이벤트 줄)만 골라 앞뒤 공백을 지워 돌려줍니다.
 * 이슈 설명·코멘트처럼 설명 문장과 로그가 섞인 글에서 로그만 꺼낼 때 씁니다.
 */
export function logLinesOf(text = '') {
  return String(text)
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter((line) => {
      if (HEADER_LINE.test(line)) return true;
      const match = line.match(EVENT_LINE);
      return Boolean(match && KNOWN_EVENTS.includes(match[6]));
    });
}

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
  let dayOffset = 0;
  let previousMs = null;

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
      const clockMs = toMs(h, m, s, frac);
      // 시각이 반나절 넘게 거꾸로 가면 자정을 넘긴 것으로 보고 하루를 더합니다 (23:59 → 00:00).
      if (previousMs !== null && clockMs < previousMs - DAY_MS / 2) dayOffset += DAY_MS;
      previousMs = clockMs;
      events.push({
        line,
        timeMs: clockMs + dayOffset,
        time: `${h.padStart(2, '0')}:${m}:${s}${frac ? `.${frac}` : ''}`,
        source,
        type,
        attrs: parseAttrs(rest),
        raw: trimmed,
      });
    });

  return { header, events, unknownLines };
}

/** 수집 프로그램이 만든 PC 리포트(머리줄 capture=pc-windows)인지 */
export const isPcReport = (text) =>
  String(parseLog(text).header.capture ?? '').toLowerCase() === CAPTURE.PC_WINDOWS;
