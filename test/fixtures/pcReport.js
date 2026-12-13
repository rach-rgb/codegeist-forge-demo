import { synthesizeEdidHex } from '../../src/core/analysis/edid';

/**
 * Windows PC 리포트: PC 리포트 스크립트(tools/pc-report)가 만드는 것과 같은 형식입니다.
 * 머리줄 값은 실제 PC에서 수집한 리포트(Lenovo, RTX 2080 SUPER, LG 모니터)를 따랐고, 시각과 EDID 는 지어낸 값입니다.
 */
export const PC_REPORT_HEADER = [
  '# capture=pc-windows',
  '# source="LENOVO 90JF00E9KA" os="Windows 11 Home 26H2 (build 26300)" gpu="NVIDIA GeForce RTX 2080 SUPER" driver=32.0.15.6109',
  '# sink="LG HDR 4K" port=HDMI mode=3840x2160@60',
].join('\n');

/** 머리줄, EDID 줄, 그 뒤에 이벤트 줄 */
export const pcReport = (...eventLines) =>
  [PC_REPORT_HEADER, `# edid=${synthesizeEdidHex()}`, ...eventLines].join('\n');
