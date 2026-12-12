import { synthesizeEdidHex } from '../../src/core/analysis/edid';

/**
 * Windows PC 리포트: 수집 프로그램(tools/hdmi-collector)이 만드는 것과 같은 형식입니다.
 * 기기 이름, 시각, EDID 는 지어낸 값입니다.
 */
export const PC_REPORT_HEADER =
  '# capture=pc-windows source="Contoso Laptop 14" os="Windows 11 Pro 23H2 (build 22631)" gpu="Contoso Graphics" driver=31.0.15.5222 sink=Kite27 port=HDMI mode=3840x2160@60';

/** 머리줄, EDID 줄, 그 뒤에 이벤트 줄 */
export const pcReport = (...eventLines) =>
  [PC_REPORT_HEADER, `# edid=${synthesizeEdidHex()}`, ...eventLines].join('\n');
