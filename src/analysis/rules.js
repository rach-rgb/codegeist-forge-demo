import { isFail, isHpdHigh, isVideoOn } from './stages';

/**
 * 분석 규칙 6개. 각 규칙의 match(ctx) 는 걸리면 근거 이벤트 배열을, 아니면 null 을 돌려줍니다.
 * ctx = { events, header }
 */

export const PRIORITY_ORDER = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

const HPD_STORM_WINDOW_MS = 2000;
const HPD_STORM_TOGGLES = 6;
const EDID_WAIT_MS = 2000;
const MAX_EVIDENCE_LINES = 20;

const ofType = (events, type) => events.filter((e) => e.type === type);
const firstIndex = (events, predicate) => events.findIndex(predicate);
const frlFails = (events) => ofType(events, 'FRL_TRAIN').filter(isFail);

/** HPD 상태가 바뀐 이벤트만 모읍니다 (같은 상태가 반복되면 하나로 봅니다). */
export function hpdToggles(events) {
  const toggles = [];
  let previous = null;
  for (const event of ofType(events, 'HPD')) {
    const state = String(event.attrs.state ?? '').toUpperCase();
    if (state && state !== previous) {
      toggles.push(event);
      previous = state;
    }
  }
  return toggles;
}

function matchHpdStorm({ events }) {
  const toggles = hpdToggles(events);
  for (let i = 0; i + HPD_STORM_TOGGLES - 1 < toggles.length; i += 1) {
    const end = toggles[i + HPD_STORM_TOGGLES - 1];
    if (end.timeMs - toggles[i].timeMs <= HPD_STORM_WINDOW_MS) {
      // 창 안에 들어오는 전환을 모두 근거로 씁니다.
      return toggles.filter(
        (t) => t.timeMs >= toggles[i].timeMs && t.timeMs <= toggles[i].timeMs + HPD_STORM_WINDOW_MS
      );
    }
  }
  return null;
}

function matchEdidFail({ events }) {
  const reads = ofType(events, 'EDID_READ');
  const failed = reads.filter(isFail);
  if (failed.length === 0 || failed.length < reads.length) return null;
  return failed;
}

function matchFrlBlack({ events }) {
  const fails = frlFails(events);
  if (fails.length === 0) return null;
  const afterFirstFail = events.slice(events.indexOf(fails[0]));
  if (afterFirstFail.some(isVideoOn)) return null;
  return [...fails, ...ofType(afterFirstFail, 'TMDS_FALLBACK')];
}

function matchFrlFallback({ events }) {
  const fails = frlFails(events);
  if (fails.length === 0) return null;
  const start = events.indexOf(fails[0]);
  const fallbackAt = firstIndex(events, (e, i) => i > start && e.type === 'TMDS_FALLBACK');
  if (fallbackAt < 0) return null;
  const video = events.find((e, i) => i > fallbackAt && isVideoOn(e));
  if (!video) return null;
  const request = ofType(events, 'MODE_REQUEST')[0];
  return [request, ...fails, events[fallbackAt], video].filter(Boolean);
}

function matchHdcpFail({ events }) {
  const failed = ofType(events, 'HDCP_AUTH').filter(isFail);
  return failed.length > 0 ? failed : null;
}

function matchNoEdid({ events }) {
  if (matchHpdStorm({ events })) return null;
  const hpd = events.find(isHpdHigh);
  if (!hpd) return null;
  const edid = events.find(
    (e) => e.type === 'EDID_READ' && e.timeMs >= hpd.timeMs && e.timeMs - hpd.timeMs <= EDID_WAIT_MS
  );
  return edid ? null : [hpd];
}

export const RULES = [
  {
    id: 'R1',
    title: 'HPD 스톰',
    stage: 'hpd',
    priority: 'High',
    condition: `HPD 상태가 ${HPD_STORM_WINDOW_MS / 1000}초 안에 ${HPD_STORM_TOGGLES}번 이상 바뀜`,
    causes: ['커넥터 접촉 불량', '케이블 불량', '싱크 전원 불안정'],
    repro: [
      '케이블을 다른 정품 케이블로 바꾸고 재시도',
      '싱크의 다른 HDMI 포트로 옮겨 재시도',
      '싱크 전원을 벽 콘센트에 직접 연결해 재시도',
    ],
    match: matchHpdStorm,
  },
  {
    id: 'R2',
    title: 'EDID 읽기 실패',
    stage: 'edid',
    priority: 'High',
    condition: 'EDID_READ 결과가 모두 OK 가 아님 (CRC_FAIL, TIMEOUT 등)',
    causes: ['DDC 신호 품질 저하', '싱크 EDID 손상'],
    repro: [
      '다른 소스 기기에서 같은 싱크의 EDID 를 읽어 비교',
      '짧은 케이블로 바꿔 DDC 신호 품질 확인',
    ],
    match: matchEdidFail,
  },
  {
    id: 'R3',
    title: 'FRL 학습 실패 후 화면 없음',
    stage: 'link',
    priority: 'Highest',
    condition: 'FRL_TRAIN 실패 뒤 VIDEO ON 이 없음',
    causes: ['케이블 대역폭 부족 (Ultra High Speed 미인증)', 'FRL 레이트 협상 오류'],
    repro: [
      '인증 Ultra High Speed HDMI 케이블로 바꿔 재시도',
      '소스 출력을 4K60 으로 낮춰 FRL 없이 화면이 나오는지 확인',
      '절전 복귀를 5회 반복해 재현율 기록',
    ],
    match: matchFrlBlack,
  },
  {
    id: 'R4',
    title: 'FRL 학습 실패 후 TMDS 폴백',
    stage: 'link',
    priority: 'Medium',
    condition: 'FRL_TRAIN 실패 → TMDS_FALLBACK → 낮은 모드로 VIDEO ON',
    causes: ['케이블 대역폭 부족 (Ultra High Speed 미인증)', '소스 FRL 설정'],
    repro: [
      '인증 Ultra High Speed HDMI 케이블로 바꿔 재시도',
      '소스에서 4K60 으로 낮춰 FRL 없이 확인',
      '절전 복귀를 5회 반복해 재현율 기록',
    ],
    match: matchFrlFallback,
  },
  {
    id: 'R5',
    title: 'HDCP 인증 실패',
    stage: 'hdcp',
    priority: 'High',
    condition: 'HDCP_AUTH 결과가 OK 가 아님',
    causes: ['HDCP 버전 불일치', '중간 리피터·스플리터'],
    repro: [
      '리피터·스플리터 없이 직접 연결해 재시도',
      '소스와 싱크의 HDCP 버전 설정 확인',
    ],
    match: matchHdcpFail,
  },
  {
    id: 'R6',
    title: 'HPD 후 EDID 읽기 없음',
    stage: 'edid',
    priority: 'Medium',
    condition: `HPD HIGH 뒤 ${EDID_WAIT_MS / 1000}초 안에 EDID_READ 가 없음`,
    causes: ['소스가 핫플러그를 받지 못함 (소스 측 원인)'],
    repro: ['소스 드라이버·펌웨어 버전 확인', '소스 재부팅 후 재연결'],
    match: matchNoEdid,
  },
];

const priorityRank = (priority) => {
  const rank = PRIORITY_ORDER.indexOf(priority);
  return rank < 0 ? PRIORITY_ORDER.length : rank;
};

/**
 * 모든 규칙을 검사해 걸린 규칙을 우선순위 순으로 돌려줍니다.
 * 반환값의 evidence 는 근거 이벤트(줄 번호·원문) 배열입니다.
 */
export function evaluateRules(ctx) {
  return RULES.map((rule, order) => {
    const evidence = rule.match(ctx);
    if (!evidence) return null;
    return {
      order,
      hit: {
        id: rule.id,
        title: rule.title,
        stage: rule.stage,
        priority: rule.priority,
        condition: rule.condition,
        causes: rule.causes,
        repro: rule.repro,
        evidence: evidence
          .slice()
          .sort((a, b) => a.line - b.line)
          .slice(0, MAX_EVIDENCE_LINES)
          .map(({ line, time, raw }) => ({ line, time, raw })),
      },
    };
  })
    .filter(Boolean)
    .sort((a, b) => priorityRank(a.hit.priority) - priorityRank(b.hit.priority) || a.order - b.order)
    .map(({ hit }) => hit);
}
