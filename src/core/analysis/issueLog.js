import { MAX_EDID_HEX_CHARS, MAX_LOG_CHARS } from '../constant/limits';
import { findEdidHexBlock, parseEdidHex } from './edid';
import { logLinesOf, parseLog, restoreLineBreaks } from './parser';
import { isPcWindowsCapture } from './stages';

/** 글 하나를 로그로 볼 최소 이벤트 줄 수. 설명 속 이벤트 한 줄 인용은 로그로 보지 않습니다. */
const MIN_LOG_EVENTS = 2;
/** 수집 프로그램이 만든 PC 리포트는 머리줄이 있어 한 줄이어도 로그입니다 (절전 복귀 한 번이 흔합니다). */
const MIN_PC_REPORT_EVENTS = 1;

/**
 * 이슈 설명·코멘트 한 개에서 분석할 것을 찾습니다. 설명 문장은 버리고 로그 줄만 모읍니다.
 * @returns {{ text, events } | { edidHex, specs? } | null} 로그(머리줄 + 이벤트 줄), 아니면 EDID hex(머리줄 기기 정보가 있으면 specs), 둘 다 없으면 null
 */
export function findLogInText(value) {
  const body = restoreLineBreaks(String(value ?? '').slice(0, MAX_LOG_CHARS));
  const text = logLinesOf(body).join('\n');
  const { header, events } = parseLog(text);
  const minEvents = isPcWindowsCapture(header.capture) ? MIN_PC_REPORT_EVENTS : MIN_LOG_EVENTS;
  if (events.length >= minEvents) return { text, events: events.length };

  const { edid: headerEdid, ...specs } = header;
  const edidHex = findEdidHexBlock(body) ?? headerEdid ?? null;
  if (!edidHex || edidHex.length > MAX_EDID_HEX_CHARS) return null;
  if (!parseEdidHex(edidHex)?.validHeader) return null;
  return Object.keys(specs).length ? { edidHex, specs } : { edidHex };
}

/**
 * 이슈의 글들에서 분석할 것을 고릅니다. 로그가 EDID 보다 먼저이고, 같은 종류면 앞에 온 글(최근 코멘트부터)이 먼저입니다.
 * @param {Array<{ text, where }>} texts 살펴볼 순서대로
 * @returns {({ text, events } | { edidHex }) & { where } | null}
 */
export function pickIssueLog(texts = []) {
  const found = texts
    .map(({ text, where }) => {
      const hit = findLogInText(text);
      return hit && { ...hit, where };
    })
    .filter(Boolean);
  return found.find((hit) => hit.text) ?? found[0] ?? null;
}
