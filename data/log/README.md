# 실제 수집 로그

`tools/collect-windows/Collect-HdmiLogs.ps1`로 실제 장비에서 수집한 원본입니다. 앱의 내장 샘플(Simulated)과 달리 Real 데이터이며, 수집 방법과 시각은 각 폴더의 `manifest.json`에 있습니다. 수정하면 manifest의 SHA-256이 맞지 않으므로 원본 그대로 두세요(Prettier 검사에서도 제외).

| 폴더 | 장비 | 내용 |
| --- | --- | --- |
| `windows/20261206-042540Z` | Windows 11, 내장 패널 1개 | 외부 HDMI 모니터는 연결하지 않음. EDID(시리얼 없는 내장 패널), 연결 종류(Internal), 해상도, 절전·복귀 1회, PnP 이벤트. HDMI 연결·해제 이벤트는 없음 |
| `windows/20261206-092334Z` | Windows 11(같은 PC), 외부 HDMI 모니터 LG HDR 4K 연결 | EDID(시리얼 제거), 연결 종류, 현재 해상도, 절전·복귀 이벤트. PnP·디스플레이 드라이버 이벤트는 없음 |
| `windows/20261206-093003Z` | Windows 11(같은 PC), 외부 HDMI 모니터 LG HDR 4K 연결 | 위와 같은 구성으로 관리자 권한 재수집. PnP·디스플레이 드라이버 이벤트는 없음 |
| `linux/20261206-111124Z` | Lenovo Legion T730-28ICO, RTX 2080 SUPER, Ubuntu 26.04.1 라이브(nouveau), 외부 HDMI 모니터 LG HDR 4K | 4K 연결 상태, EDID(시리얼 제거), 지원 모드 34개, `drm.debug=0x14`, 90초 안내 모드에서 케이블을 두 번 뽑았다 꽂은 연결·해제 4회(UTC 밀리초), udev 이벤트, 커널 로그. HDCP 속성은 얻지 못함 |
