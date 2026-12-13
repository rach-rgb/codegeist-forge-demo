/** 연결 장치(어댑터) 종류. 로그 헤더 `adapter=` 에는 id 를 적습니다. */

export const ADAPTER_ID = {
  NONE: 'none',
  PCON: 'pcon',
  DOCK: 'dock',
  AVR: 'avr',
  SPLITTER: 'splitter',
  EXTENDER: 'extender',
  OTHER: 'other',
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

/**
 * chain: 연결 경로에 더해지는 단계 종류 (null = 단계 없음). label 은 화면 표시용.
 * offered: false 는 선택 목록에는 없지만 로그에 적힌 값은 계속 읽는 종류입니다.
 * formerLabel: 예전에 저장된 로그가 `adapter=` 에 적은 라벨.
 */
export const ADAPTER_KINDS = [
  {
    id: ADAPTER_ID.NONE,
    label: 'No adapter',
    formerLabel: 'Direct HDMI-to-HDMI (No adapter)',
    chain: null,
  },
  {
    id: ADAPTER_ID.PCON,
    label: 'USB-C or DisplayPort to HDMI adapter',
    formerLabel: 'USB-C / DP-to-HDMI Active Adapter (PCON)',
    chain: CHAIN_KIND.ADAPTER,
  },
  { id: ADAPTER_ID.DOCK, label: 'Dock', chain: CHAIN_KIND.ADAPTER },
  { id: ADAPTER_ID.AVR, label: 'Soundbar or AV receiver', chain: CHAIN_KIND.REPEATER },
  { id: ADAPTER_ID.SPLITTER, label: 'Splitter or switch', chain: CHAIN_KIND.REPEATER },
  { id: ADAPTER_ID.EXTENDER, label: 'Extender or coupler', chain: CHAIN_KIND.ADAPTER },
  { id: ADAPTER_ID.OTHER, label: 'Other adapter', chain: CHAIN_KIND.ADAPTER },
  {
    id: ADAPTER_ID.HDMI_TO_DP,
    label: 'HDMI-to-DP Active Converter',
    chain: CHAIN_KIND.ADAPTER,
    offered: false,
  },
  {
    id: ADAPTER_ID.REPEATER,
    label: 'AVR / Soundbar / HDMI Splitter Repeater',
    chain: CHAIN_KIND.REPEATER,
    offered: false,
  },
  {
    id: ADAPTER_ID.CEC_BLOCKER,
    label: 'CEC-Blocking Adapter (Pin 13 Open)',
    chain: CHAIN_KIND.CEC_BLOCKER,
    offered: false,
  },
];
