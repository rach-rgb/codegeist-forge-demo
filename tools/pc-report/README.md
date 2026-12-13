# Windows PC 리포트 스크립트 (`Check-MyPC.ps1`)

프로젝트 페이지 **Log input → Check my PC** 에서 안내하는 PowerShell 스크립트입니다. PC와 연결된 디스플레이 정보를 읽어 앱 로그 형식의 리포트를 만들고 클립보드에 복사합니다. 사용자는 Jira에 붙여넣고 **Analyze** 를 누르면 됩니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\Check-MyPC.ps1"
```

- `-ExecutionPolicy Bypass` 는 이 실행 한 번에만 적용되며 PC의 실행 정책 설정은 바뀌지 않습니다.
- 설치가 없고, 설정을 바꾸지 않으며, 관리자 권한과 네트워크 전송이 없습니다. 클립보드에 복사하고 스크립트 옆에 `hdmi-report.txt` 를 저장하는 것이 전부입니다.
- 회사 정책으로 PowerShell 이 제한 모드인 PC에서는 동작하지 않고 그 사실을 알려 줍니다.

## 리포트에 들어가는 것

| 줄                                                 | 내용                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| `# capture=pc-windows`                             | 로그 종류 표시                                                                 |
| `# source=...`                                     | PC 모델, Windows 버전, 그래픽 카드와 드라이버                                  |
| `# sink=...`                                       | 모니터 이름, 연결 단자, 화면 모드                                              |
| `# edid=<hex>`                                     | Windows가 보관한 EDID. 시리얼 번호와 시리얼 문자열은 지우고 체크섬을 다시 계산 |
| `HH:MM:SS.mmm SRC RESUME`                          | 절전 복귀 (Kernel-Power 107)                                                   |
| `HH:MM:SS.mmm SRC ERROR code=DISPLAY_DRIVER_RESET` | 디스플레이 드라이버 복구 (Display 4101)                                        |

- 이벤트는 최근 24시간, 최대 50줄입니다.
- 외장 디스플레이를 못 찾았거나 EDID도 최근 이벤트도 없으면 리포트를 만들지 않고 알려 줍니다.
- 외장 디스플레이가 여러 대면 번호를 골라 한 대만 리포트합니다.

## 넣지 않는 것

Windows는 핫플러그, EDID 읽기 결과, 링크 훈련, HDCP, 화면 켜짐·꺼짐을 기록하지 않습니다. 앱은 `# capture=pc-windows` 로그의 해당 단계를 "이 로그로는 볼 수 없음"으로 둡니다.
