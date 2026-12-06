/** 지식 그래프(원인 노드·원인 확정) 키와 이름. 원인 분류 키는 여기서만 정의합니다. */

/** 원인 노드(알려진 원인 티켓)에 붙는 라벨. 사례 티켓의 단계·규칙 라벨은 붙이지 않아 중복 검색에 걸리지 않습니다. */
export const CAUSE_LABEL = 'hdmi-known-cause';
/** 원인이 확정된 사례 티켓에 붙는 라벨. 판정 게이트가 단계 라벨과 함께 이 라벨로 찾습니다. */
export const CAUSE_CONFIRMED_LABEL = 'hdmi-cause-confirmed';
/** 원인 노드 요약 맨 앞 표식 */
export const CAUSE_SUMMARY_TAG = '[HDMI cause]';
/** 이슈 패널 RootCause 선택 목록의 "새 원인 만들기" 항목 값 */
export const NEW_CAUSE_OPTION = '__new__';

/** 원인 분류 → 이름. 키 순서가 곧 선택 목록 순서입니다. */
export const CAUSE_CATEGORY_LABELS = {
  'source-firmware': 'Source firmware or driver',
  'sink-firmware': 'Sink firmware',
  cable: 'Cable',
  adapter: 'Adapter, dongle or repeater',
  'edid-content': 'EDID content',
  'hdcp-keys': 'HDCP keys or version',
  'hpd-power': 'HPD or power',
  configuration: 'Configuration or settings',
  unknown: 'Unknown',
};
export const CAUSE_CATEGORY_KEYS = Object.keys(CAUSE_CATEGORY_LABELS);

/** 지금 로그와 과거 사례가 겹치는 기기 정보 → 이름 */
export const CONTEXT_MATCH_LABELS = {
  sink: 'same sink model',
  sinkFw: 'same sink firmware',
  source: 'same source',
  cable: 'same cable',
  customer: 'same customer',
};
