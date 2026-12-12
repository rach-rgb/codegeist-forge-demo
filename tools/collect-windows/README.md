# Windows HDMI 로그 수집기

Windows PC에서 실제로 얻을 수 있는 HDMI 관련 기록을 원본 파일과 manifest로 저장하는 PowerShell 스크립트입니다. 설치가 필요 없고 읽기만 합니다. 앱의 로그 형식은 바꾸지 않습니다. 배경은 이슈 #22를 참고하세요.

## 실행

```powershell
powershell -ExecutionPolicy Bypass -File .\Collect-HdmiLogs.ps1 -Days 14
```

관리자 권한 PowerShell에서 실행하면 Kernel-PnP 로그까지 읽을 수 있습니다. 결과는 `hdmi-capture\<날짜>Z\` 에 저장됩니다(`-OutDir`로 변경).

| 옵션                  | 기본값 | 설명                                               |
| --------------------- | ------ | -------------------------------------------------- |
| `-Days`               | 7      | 이벤트를 거슬러 올라갈 일수                        |
| `-MaxEventsPerSource` | 500    | 소스별 최대 이벤트 수(오래된 순)                   |
| `-IncludeSerial`      | 끔     | EDID 시리얼을 지우지 않음. 본인 PC 안에서만 쓰세요 |
| `-KeepHostInfo`       | 끔     | 이벤트 문구의 호스트명·사용자명을 지우지 않음      |

## Jira에 붙여 넣을 로그 만들기

```powershell
powershell -ExecutionPolicy Bypass -File .\Collect-HdmiLogs.ps1 -Days 1 -ForJira -Symptom "절전 후 화면이 안 나옴"
```

수집한 뒤 `ConvertTo-AppLog.ps1`이 앱 로그 형식의 `jira-log.txt`를 만들고 클립보드에 복사합니다. Jira 이슈 설명에 붙여 넣으면 HDMI Analysis 패널이 찾아 분석합니다.

- 최근 30분 기록만 담습니다(`-Minutes`로 변경).
- 담는 것: 절전 복귀, 모니터 장치 시작·제거(HPD 근사), 디스플레이 드라이버 복구, 수집 시점의 화면 상태, 외부 모니터의 EDID. Windows 이벤트 문구는 옮기지 않습니다.
- 외부 HDMI·DisplayPort 모니터가 켜져 있지 않으면 디스플레이 정보 없이 만들고 경고를 냅니다.
- 해상도는 외부 모니터만 켜져 있을 때 적습니다. Windows가 어댑터 단위로만 알려 주기 때문입니다.

## 수집하는 것

| 파일                                              | 출처                                                 | 내용                                                                                             |
| ------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `edid-*.bin`, `edid-*.hex.txt`, `edid-index.json` | 레지스트리 `Enum\DISPLAY\...\Device Parameters\EDID` | 모니터별 EDID 원본과 요약(제조사, 제품 코드, 버전)                                               |
| `connection.json`                                 | WMI `WmiMonitorConnectionParams`                     | 모니터별 연결 종류(HDMI, DisplayPort 등)와 활성 여부                                             |
| `video-mode.json`                                 | `Win32_VideoController`                              | 수집 시점의 해상도, 주사율, 드라이버 버전                                                        |
| `events-power.json`                               | Kernel-Power 42, 107                                 | 절전 진입과 복귀                                                                                 |
| `events-pnp.json`                                 | Kernel-PnP 구성 로그                                 | DISPLAY 장치가 들어간 장치 시작·제거 이벤트(HPD 근사)                                            |
| `events-display-driver.json`                      | Display 4101                                         | 디스플레이 드라이버 복구                                                                         |
| `manifest.json`                                   |                                                      | 도구 버전, 수집 시각(UTC), OS 빌드, 관리자 여부, 소스별 수집 방법·상태·개수·SHA-256, 스크럽 여부 |

각 소스의 상태는 `ok`, `empty`(없음), `unavailable`(로그가 꺼져 있거나 권한 부족), `error` 중 하나로 manifest에 남습니다.

## 수집하지 못하는 것

HPD 정확한 시각(장치 도착·제거로 근사만), EDID 읽기 실패, HDCP 상태, FRL 훈련 결과, SCDC lane lock·CED, 5V·클럭 검출, 싱크 펌웨어·케이블 인증·증상(사용자 입력). 연결 종류는 커넥터 계열만 알려 주며 HDMI 버전이나 링크 속도는 알 수 없습니다. 해상도는 수집 시점 값이고 변경 이력은 없습니다.

## 개인정보 처리

기본값으로 EDID의 시리얼 번호(바이트 12-15)와 시리얼 문자열 디스크립터를 지우고 체크섬을 다시 계산합니다. 이벤트 문구의 호스트명과 사용자명은 `<host>`, `<user>`로 바꿉니다. EDID·연결 파일의 모니터 인스턴스 ID는 짧은 해시로 대체합니다(이벤트 문구 속 장치 경로는 그대로 두며 개인 정보가 아닌 하드웨어 경로입니다). 공유하기 전에 파일을 한 번 훑어보세요.
