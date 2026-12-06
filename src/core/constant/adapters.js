/** 연결 장치(어댑터) 종류. 로그 헤더 `adapter=` 에는 id 를 적습니다. */

export const ADAPTER_ID = {
  NONE: 'none',
  PCON: 'pcon',
  HDMI_TO_DP: 'hdmi-to-dp',
  REPEATER: 'repeater',
  CEC_BLOCKER: 'cec-blocker',
};

/** 연결 경로에 더해지는 한 단계의 종류 */
export const CHAIN_KIND = {
  ADAPTER: 'adapter',
  REPEATER: 'repeater',
  CEC_BLOCKER: 'cec-blocker',
};

/** chain: 연결 경로에 더해지는 단계 종류 (null = 단계 없음). label 은 화면 표시용 */
export const ADAPTER_KINDS = [
  { id: ADAPTER_ID.NONE, label: 'Direct HDMI-to-HDMI (No adapter)', chain: null },
  {
    id: ADAPTER_ID.PCON,
    label: 'USB-C / DP-to-HDMI Active Adapter (PCON)',
    chain: CHAIN_KIND.ADAPTER,
  },
  {
    id: ADAPTER_ID.HDMI_TO_DP,
    label: 'HDMI-to-DP Active Converter',
    chain: CHAIN_KIND.ADAPTER,
  },
  {
    id: ADAPTER_ID.REPEATER,
    label: 'AVR / Soundbar / HDMI Splitter Repeater',
    chain: CHAIN_KIND.REPEATER,
  },
  {
    id: ADAPTER_ID.CEC_BLOCKER,
    label: 'CEC-Blocking Adapter (Pin 13 Open)',
    chain: CHAIN_KIND.CEC_BLOCKER,
  },
];
