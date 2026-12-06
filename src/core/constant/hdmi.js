/** HDMI 규격 한도, FRL 표, EDID 기본값. 이 숫자들은 여기서만 정의합니다. */

/** HDMI 1.4 / 2.0 TMDS 한도 (MHz, Gbps) */
export const TMDS_LIMIT = {
  HDMI_1_4: { clockMhz: 340, gbps: 10.2 },
  HDMI_2_0: { clockMhz: 600, gbps: 18.0 },
};

/** HDMI 2.1 FRL 최대 속도 (Gbps). FRL 표에 없는 값일 때의 기준 */
export const FRL_MAX_GBPS = 48.0;

/** HDMI 규격 id */
export const HDMI_ID = {
  V1_4: 'hdmi-1.4',
  V2_0: 'hdmi-2.0',
  V2_1: 'hdmi-2.1',
  UNKNOWN: 'unknown',
};

export const HDMI_STANDARDS = [
  {
    id: HDMI_ID.V1_4,
    label: 'HDMI 1.4 (High Speed)',
    maxClockMhz: TMDS_LIMIT.HDMI_1_4.clockMhz,
    maxGbps: TMDS_LIMIT.HDMI_1_4.gbps,
  },
  {
    id: HDMI_ID.V2_0,
    label: 'HDMI 2.0 (Premium High Speed)',
    maxClockMhz: TMDS_LIMIT.HDMI_2_0.clockMhz,
    maxGbps: TMDS_LIMIT.HDMI_2_0.gbps,
  },
  {
    id: HDMI_ID.V2_1,
    label: 'HDMI 2.1 (Ultra High Speed)',
    maxClockMhz: null,
    maxGbps: FRL_MAX_GBPS,
  },
];

/** HDMI 2.1 HF-VSDB Max_FRL_Rate 코드(1..6) → 이름(레인당 속도 × 레인 수)과 총 속도(Gbps) */
export const FRL_RATES = [
  { code: 1, label: '3G×3', gbps: 9.0 },
  { code: 2, label: '6G×3', gbps: 18.0 },
  { code: 3, label: '6G×4', gbps: 24.0 },
  { code: 4, label: '8G×4', gbps: 32.0 },
  { code: 5, label: '10G×4', gbps: 40.0 },
  { code: 6, label: '12G×4', gbps: 48.0 },
];
export const FRL_RATE_BY_CODE = Object.fromEntries(FRL_RATES.map((r) => [r.code, r.label]));
export const CODE_BY_FRL_RATE = Object.fromEntries(FRL_RATES.map((r) => [r.label, r.code]));
export const FRL_GBPS = Object.fromEntries(FRL_RATES.map((r) => [r.label, r.gbps]));

/** 요청 모드를 알 수 없을 때 쓰는 기본 모드 */
export const DEFAULT_MODE = '3840x2160@60';

/** EDID 에 쓰는 기본 CEC 물리 주소 (소스 직결) */
export const DEFAULT_CEC_ADDRESS = '1.0.0.0';
