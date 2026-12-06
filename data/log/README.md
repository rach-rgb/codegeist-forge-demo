# 실제 수집 로그

`tools/collect-windows/Collect-HdmiLogs.ps1`(Windows) 또는 `tools/collect-linux/collect-hdmi-logs.sh`(Linux)로 실제 장비에서 수집한 원본입니다. 앱의 내장 샘플(Simulated)과 달리 Real 데이터이며, 수집 방법과 시각은 각 폴더의 `manifest.json`에 있습니다. 수정하면 manifest의 SHA-256이 맞지 않으므로 원본 그대로 두세요(Prettier 검사에서도 제외).

| 폴더 | 장비 | 내용 |
| --- | --- | --- |
| `windows/20261206-042540Z` | Windows 11, 내장 패널 1개 | 외부 HDMI 모니터는 연결하지 않음. EDID(시리얼 없는 내장 패널), 연결 종류(Internal), 해상도, 절전·복귀 1회, PnP 이벤트. HDMI 연결·해제 이벤트는 없음 |
