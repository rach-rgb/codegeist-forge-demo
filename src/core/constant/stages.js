/** HDMI 연결 단계 id, 이름, 상태 값. 단계 id 는 여기서만 정의합니다. */

export const STAGE = {
  HPD: 'hpd',
  EDID: 'edid',
  LINK: 'link',
  HDCP: 'hdcp',
  VIDEO: 'video',
};

/** 단계 id → 이름 (순서대로) */
export const STAGE_LABELS = {
  [STAGE.HPD]: 'HPD',
  [STAGE.EDID]: 'EDID',
  [STAGE.LINK]: 'Link (FRL/TMDS)',
  [STAGE.HDCP]: 'HDCP',
  [STAGE.VIDEO]: 'VIDEO',
};
export const STAGE_IDS = Object.keys(STAGE_LABELS);

/** 단계 id → 일반 사용자에게 보여 주는 쉬운 이름 (약어 없이) */
export const STAGE_PLAIN_LABELS = {
  [STAGE.HPD]: 'Display detected',
  [STAGE.EDID]: 'Display information',
  [STAGE.LINK]: 'Connection',
  [STAGE.HDCP]: 'Copy protection',
  [STAGE.VIDEO]: 'Picture',
};

/**
 * 단계 상태 값
 *   ok        성공
 *   degraded  성공했지만 낮은 품질로 (예: FRL 실패 후 TMDS 폴백)
 *   fail      실패
 *   skipped   로그에 없지만 다음 단계가 성공해 건너뛴 것으로 봄 (예: HDCP 없는 콘텐츠)
 *   missing   도달하지 못함
 *   unobserved 이 로그 출처(# capture=)로는 볼 수 없는 단계 (실패나 미도달로 세지 않음)
 */
export const STAGE_STATUS = {
  OK: 'ok',
  DEGRADED: 'degraded',
  FAIL: 'fail',
  SKIPPED: 'skipped',
  MISSING: 'missing',
  UNOBSERVED: 'unobserved',
};

/** 단계 상태별 문구 (티켓 본문, 단계 그림) */
export const STATUS_TEXT = {
  [STAGE_STATUS.OK]: 'Passed',
  [STAGE_STATUS.DEGRADED]: 'Reduced',
  [STAGE_STATUS.FAIL]: 'Failed',
  [STAGE_STATUS.SKIPPED]: 'Not in log (skipped)',
  [STAGE_STATUS.MISSING]: 'Not reached',
  [STAGE_STATUS.UNOBSERVED]: 'Not visible in this log type',
};

/**
 * 로그 출처 (머리줄 "# capture=<값>"). 출처마다 볼 수 있는 단계가 다릅니다.
 * 머리줄이 없거나 모르는 값이면 모든 단계를 볼 수 있다고 봅니다 (디스플레이 쪽·계측기 수준 로그, 내장 샘플).
 */
export const CAPTURE = {
  PC_WINDOWS: 'pc-windows',
  PC_LINUX: 'pc-linux',
  LAB: 'lab',
};
export const CAPTURE_LABELS = {
  [CAPTURE.PC_WINDOWS]: 'Windows PC log',
  [CAPTURE.PC_LINUX]: 'Linux PC log (kernel display debug on)',
  [CAPTURE.LAB]: 'Display-side or analyzer capture',
};
/** 출처별로 로그에 나올 수 있는 단계 */
export const OBSERVABLE_STAGES = {
  // Windows 는 연결 단계를 하나도 기록하지 않습니다(화면 켜짐·꺼짐 포함). PC 리포트에는 사양과 이벤트만 있습니다.
  [CAPTURE.PC_WINDOWS]: [],
  [CAPTURE.PC_LINUX]: [STAGE.HPD, STAGE.EDID, STAGE.VIDEO],
  [CAPTURE.LAB]: STAGE_IDS,
};
/** 출처별 보류 안내: 이 출처로는 볼 수 없는 것과, 더 보려면 무엇이 필요한지 */
export const CAPTURE_HINTS = {
  [CAPTURE.PC_WINDOWS]:
    'A Windows PC log cannot show hot-plug, EDID reads, link training, HDCP or when video turned off. Add the symptom and how often it happens, or capture on Linux with kernel display debug on.',
  [CAPTURE.PC_LINUX]:
    'A Linux PC log cannot show link training or HDCP steps. For those, a display-side or analyzer capture is needed.',
};

/** 신호 점검 항목의 근거 수준: 로그에 보고된 값 / 다른 이벤트로 추론한 값 / 로그에 없음 */
export const SIGNAL_BASIS = {
  OBSERVED: 'observed',
  INFERRED: 'inferred',
  NOT_OBSERVED: 'not-observed',
};
/** HDMI signal line ids (pin groups) in the signal check */
export const SIGNAL_ID = {
  POWER: 'pin18-5v',
  HPD: 'pin19-hpd',
  DDC: 'pin15-16-ddc',
  LANES: 'pin1-12-lanes',
  CEC: 'pin13-cec',
};
/** Signal line id → name shown in the table, with its connector pins. */
export const SIGNAL_NAMES = {
  [SIGNAL_ID.POWER]: 'Power (pin 18)',
  [SIGNAL_ID.HPD]: 'Display connection (pin 19)',
  [SIGNAL_ID.DDC]: 'Display data (pins 15/16)',
  [SIGNAL_ID.LANES]: 'Data lanes (pins 1–12)',
  [SIGNAL_ID.CEC]: 'Device control (pin 13)',
};
