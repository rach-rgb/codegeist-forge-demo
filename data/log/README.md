# 실제 수집 로그

`tools/collect-windows/Collect-HdmiLogs.ps1`로 실제 장비에서 수집한 원본입니다. 앱의 내장 샘플(Simulated)과 달리 Real 데이터이며, 수집 방법과 시각은 각 폴더의 `manifest.json`에 있습니다. 수정하면 manifest의 SHA-256이 맞지 않으므로 원본 그대로 두세요(Prettier 검사에서도 제외).

한 가지는 수집 뒤에 고쳤습니다. 외부 모니터 EDID를 담은 세 폴더(`windows/20261206-092334Z`, `windows/20261206-093003Z`, `linux/20261206-111124Z`)는 CTA-861 확장 블록에 모니터 시리얼 번호 문자열이 남아 있었습니다. `.bin`·`.hex.txt`의 해당 문자열을 `SCRUBBED`로 바꾸고, 블록 체크섬과 `manifest.json`의 SHA-256을 다시 계산했습니다.

| 폴더 | 장비 | 내용 |
| --- | --- | --- |
| `windows/20261206-042540Z` | Windows 11, 내장 패널 1개 | 외부 HDMI 모니터는 연결하지 않음. EDID(시리얼 없는 내장 패널), 연결 종류(Internal), 해상도, 절전·복귀 1회, PnP 이벤트. HDMI 연결·해제 이벤트는 없음 |
| `windows/20261206-092334Z` | Windows 11(같은 PC), 외부 HDMI 모니터 LG HDR 4K 연결 | EDID(시리얼 제거), 연결 종류, 현재 해상도, 절전·복귀 이벤트. PnP·디스플레이 드라이버 이벤트는 없음 |
| `windows/20261206-093003Z` | Windows 11(같은 PC), 외부 HDMI 모니터 LG HDR 4K 연결 | 위와 같은 구성으로 관리자 권한 재수집. PnP·디스플레이 드라이버 이벤트는 없음 |
| `linux/20261206-111124Z` | Lenovo Legion T730-28ICO, RTX 2080 SUPER, Ubuntu 26.04.1 라이브(nouveau), 외부 HDMI 모니터 LG HDR 4K | 4K 연결 상태, EDID(시리얼 제거), 지원 모드 34개, `drm.debug=0x14`, 90초 안내 모드에서 케이블을 두 번 뽑았다 꽂은 연결·해제 4회(UTC 밀리초), udev 이벤트, 커널 로그. HDCP 속성은 얻지 못함 |

## 알려진 누락과 주의점

- `linux/20261206-111124Z`의 `watch-status.log`(커넥터 상태 변화의 UTC 시각)는 `manifest.json`에 해시가 있지만 저장소에 없습니다. 루트 `.gitignore`의 `*.log` 규칙에 걸려 커밋되지 않았고 로컬 원본도 남아 있지 않습니다. 같은 연결·해제는 `watch-dmesg.txt`(부팅 후 초)와 `watch-udev.txt`에 남아 있습니다. 이후 `data/log` 아래 `.log` 파일은 `.gitignore` 예외로 커밋됩니다.
- 같은 폴더의 `dmesg-hdmi.txt`는 2000줄 상한이 화면 갱신 잡음으로 채워져 연결·EDID 줄이 없습니다. 연결·해제 근거는 `watch-dmesg.txt`를 보세요.
- 같은 폴더 커널 로그의 I2C 시간 초과 줄은 그래픽 카드의 USB-C 컨트롤러 기능에서 나온 것이며 HDMI DDC(EDID) 오류가 아닙니다.
- `manifest.json`의 `host_and_user_names_removed: false`는 수집 스크립트가 호스트 이름을 지우지 않았다는 뜻입니다. 남은 호스트 이름은 라이브 USB 기본값입니다.
