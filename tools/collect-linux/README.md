# Linux HDMI 로그 수집기

Linux PC에서 실제로 얻을 수 있는 HDMI 관련 기록(DRM/KMS)을 원본 파일과 manifest로 저장하는 bash 스크립트입니다. 설치가 필요 없고 시스템을 읽기만 하므로 라이브 USB로 부팅한 상태에서도 쓸 수 있습니다. 출력 구조는 Windows 수집기(`tools/collect-windows/`)와 같고, 앱의 로그 형식은 바꾸지 않습니다. 배경은 이슈 #22를 참고하세요.

## 실행

```bash
./collect-hdmi-logs.sh --days 14
sudo ./collect-hdmi-logs.sh --days 14      # dmesg가 제한된 배포판
./collect-hdmi-logs.sh --watch 60          # 60초 동안 케이블을 뽑고 꽂는 안내 모드
```

결과는 `hdmi-capture/<날짜>Z/` 에 저장됩니다(`--out`으로 변경). 필요한 도구는 bash 4 이상, coreutils, `od`, `sed`, `awk`이며 `dmesg`, `journalctl`, `lspci`, `modetest`, `drm_info`, `udevadm`은 있으면 쓰고 없으면 건너뜁니다.

| 옵션               | 기본값           | 설명                                                        |
| ------------------ | ---------------- | ----------------------------------------------------------- |
| `--days N`         | 7                | `journalctl -k`를 거슬러 올라갈 일수                        |
| `--watch SECONDS`  | 끔               | 안내 모드. 이 시간 동안 연결 상태 변화와 커널 메시지를 기록 |
| `--include-serial` | 끔               | EDID 시리얼을 지우지 않음. 본인 PC 안에서만 쓰세요          |
| `--keep-host-info` | 끔               | 로그의 호스트명·사용자명을 지우지 않음                      |
| `--out DIR`        | `./hdmi-capture` | 출력 위치                                                   |
| `--drm-dir DIR`    | `/sys/class/drm` | 테스트용. 가짜 DRM 트리를 가리킬 때 사용                    |

## 수집하는 것

| 파일                                                    | 출처                                                 | 내용                                                                                        |
| ------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `connectors.json`                                       | `/sys/class/drm/card*-*/{status,enabled,dpms,modes}` | 커넥터별 연결 여부, 활성 여부, 지원 모드                                                    |
| `edid-*.bin`, `edid-*.hex.txt`, `edid-index.json`       | `/sys/class/drm/card*-*/edid`                        | 커넥터별 EDID 원본과 요약(제조사, 제품 코드, 모니터 이름, 버전)                             |
| `dmesg-hdmi.txt`                                        | `dmesg`                                              | HPD, EDID, drm, HDMI, 드라이버 관련 줄(부팅 후 초 단위 시각)                                |
| `journal-kernel-hdmi.txt`                               | `journalctl -k`                                      | 같은 필터를 이전 부팅까지 포함해 UTC 시각으로 저장                                          |
| `drm-debug.json`                                        | `/sys/module/drm/parameters/debug`, `/proc/cmdline`  | `drm.debug` 값과 KMS 메시지 켜짐 여부                                                       |
| `hdcp-property.txt`                                     | `modetest -c` 또는 `drm_info` (설치된 경우)          | Content Protection 속성 값(Undesired/Desired/Enabled)                                       |
| `system.json`                                           | DMI sysfs, `lspci`, sysfs, `uname`                   | 모델, GPU, 드라이버, 커널 버전, 가동 시간, 부팅 시각(UTC 근사). 시리얼 번호는 읽지 않음     |
| `watch-status.log`, `watch-dmesg.txt`, `watch-udev.txt` | `--watch` 안내 모드                                  | 0.2초 간격 상태 변화(UTC 밀리초), 그 동안의 커널 메시지, udev DRM 이벤트                    |
| `manifest.json`                                         |                                                      | 도구 버전, 수집 시각(UTC), OS, 관리자 여부, 소스별 수집 방법·상태·개수·SHA-256, 스크럽 여부 |

각 소스의 상태는 `ok`, `empty`(없음), `unavailable`(도구 없음 또는 권한 부족), `error` 중 하나로 manifest에 남습니다. 커널 로그는 `dmesg` 시각이 부팅 후 초 단위이므로 `system.json`의 `boot_time_utc_approx`로 시계에 맞추세요.

## HPD 로그를 자세히 남기려면 (drm.debug)

기본 설정에서는 커널이 HPD와 EDID 읽기 실패를 거의 남기지 않습니다. 연결·해제를 재현하기 **전에** 켜 두면 줄이 훨씬 자세해집니다. 이 스크립트는 값을 바꾸지 않으므로 직접 설정해야 합니다(root 필요).

```bash
echo 0x14 | sudo tee /sys/module/drm/parameters/debug   # KMS(0x04) + ATOMIC(0x10)
# 부팅 때부터: 커널 명령줄에 drm.debug=0x14 추가 (라이브 USB는 부팅 메뉴에서 편집)
echo 0 | sudo tee /sys/module/drm/parameters/debug      # 끝나면 되돌리기
```

KMS 비트(0x04)만 있어도 HPD와 EDID 줄이 나옵니다. 0x1e까지 올리면 훨씬 시끄럽습니다. 로그가 커져 버퍼에서 밀릴 수 있으므로 재현 직후 바로 수집하세요.

## 권한

- 일반 사용자: `/sys/class/drm` 읽기, DMI 모델, `lspci`는 대부분 가능합니다.
- `dmesg`가 `kernel.dmesg_restrict=1`이면 root가 필요합니다. 이때는 `journalctl -k`(systemd-journal 그룹 또는 root)로 대신 읽습니다.
- `modetest`는 `/dev/dri/card*`를 읽을 수 있어야 합니다(video 그룹 또는 root).
- debugfs(`/sys/kernel/debug/dri/`)는 root 전용이며 읽지 않습니다.

## 수집하지 못하는 것

FRL 훈련 결과, SCDC lane lock·CED, 5V·클럭 검출, HDCP 인증 단계(속성 값만 가능), 싱크 펌웨어·케이블 인증·증상(사용자 입력). HPD 시각은 `drm.debug` KMS를 켰거나 `--watch`를 쓴 경우에만 얻습니다. 이 항목들은 manifest의 `not_collectable`에도 적혀 있습니다. WSL, VM, 컨테이너에는 DRM 커넥터가 없어 EDID와 연결 상태는 비어 있습니다.

## 개인정보 처리

기본값으로 EDID의 시리얼 번호(바이트 12-15)와 시리얼 문자열 디스크립터를 지우고 체크섬을 다시 계산합니다. 로그의 호스트명과 사용자명은 `<host>`, `<user>`로, MAC 주소 모양 문자열과 `serial ...` 값은 `<mac>`, `<serial>`로 바꿉니다. 3글자 미만 이름과 `root`는 건너뜁니다. 호스트명이 `ubuntu`처럼 흔한 단어면 커널 문구가 같이 바뀔 수 있습니다. 드라이버가 EDID 바이트를 로그에 덤프하면 그 안의 시리얼은 지워지지 않으니 공유하기 전에 파일을 한 번 훑어보세요.
