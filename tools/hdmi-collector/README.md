# Windows PC 리포트 도구 (`hdmi-collector.exe`)

프로젝트 페이지 **Log input → Check my PC** 에서 받는 Windows 프로그램입니다. 더블클릭하면 PC와 연결된 디스플레이 정보를 읽어 앱 로그 형식의 리포트를 만들고 클립보드에 복사합니다. 사용자는 Jira에 붙여넣고 **Analyze** 를 누르면 됩니다. 설치가 없고, 아무것도 바꾸지 않으며, 관리자 권한도 필요 없습니다.

## 리포트에 들어가는 것

| 줄                                                 | 출처                                                                         | 내용                                                                                                                    |
| -------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `# capture=pc-windows ...`                         | BIOS·Windows 레지스트리, `QueryDisplayConfig`, 그래픽 어댑터 장치 키         | `source`(PC 모델), `os`, `gpu`, `driver`, `sink`(모니터 이름), `port`(HDMI/DisplayPort/DVI), `mode`(지금 해상도·주사율) |
| `# edid=<hex>`                                     | 레지스트리 `Enum\DISPLAY\...\Device Parameters\EDID` (Windows가 보관한 사본) | EDID 원본. 시리얼 번호(바이트 12–15)와 시리얼 문자열은 지우고 체크섬을 다시 계산                                        |
| `HH:MM:SS.mmm SRC RESUME`                          | 시스템 로그 Kernel-Power 107                                                 | 절전에서 복귀한 시각                                                                                                    |
| `HH:MM:SS.mmm SRC ERROR code=DISPLAY_DRIVER_RESET` | 시스템 로그 Display 4101                                                     | 디스플레이 드라이버가 응답을 멈췄다 복구된 시각                                                                         |

- 이벤트는 수집 시점부터 **최근 24시간**, 최대 50줄입니다. 앱의 로그 줄은 날짜 없이 시각만 쓰므로 하루를 넘는 이벤트는 순서를 맞출 수 없기 때문입니다.
- 외장 디스플레이를 못 찾았거나, EDID 도 최근 이벤트도 없으면 리포트를 만들지 않고 "읽을 정보가 없다"고 알려 줍니다. 클립보드는 바꾸지 않습니다.
- 외장 디스플레이가 여러 대면 번호를 골라 한 대만 리포트합니다(HDMI가 먼저). 노트북 내장 화면은 제외합니다.
- 리포트는 클립보드에 복사되고, 실행 파일 옆(안 되면 임시 폴더)에 `hdmi-report.txt` 로도 저장됩니다. 그 밖에는 아무것도 설치하거나 바꾸지 않습니다. 화면 안내와 도구 출력에 같은 내용을 적습니다.

## 넣지 않는 것 (가짜 값을 만들지 않음)

Windows는 HPD(핫플러그), EDID 읽기 결과, 링크 훈련(FRL/TMDS), HDCP, 화면 켜짐·꺼짐을 기록하지 않습니다. 그래서 리포트에 그런 줄이 없고, 앱은 `# capture=pc-windows` 로그의 다섯 단계를 모두 "이 로그로는 볼 수 없음"으로 두며 그 단계가 필요한 규칙은 검사하지 않습니다. Kernel-PnP 장치 도착·제거는 HPD와 같지 않아 쓰지 않습니다. 증상은 사용자가 Jira에 직접 적습니다.

## 빌드와 배포

```bash
cd tools/hdmi-collector
go test ./...
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o hdmi-collector.exe .
```

- CI(`.github/workflows/ci.yml` 의 `collector`)가 `gofmt`, `go vet`, `go test`, Windows 빌드를 확인합니다.
- `collector-v*` 태그를 푸시하거나 **Collector release** 워크플로를 수동 실행하면 exe와 SHA-256을 GitHub 릴리스에 올립니다. 프로젝트 페이지는 `releases/latest/download/hdmi-collector.exe` 로 연결합니다.
- 코드 서명이 없어 처음 실행할 때 Windows SmartScreen 경고가 뜰 수 있습니다(추가 정보 → 실행).
