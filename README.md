# HDMI Log Analyzer (Codegeist Forge Demo)

HDMI 연결 로그를 붙여넣으면 어느 단계(HPD → EDID → 링크 → HDCP → VIDEO)에서 깨졌는지 규칙으로 판정하고, 근거 줄이 담긴 Jira 버그 티켓을 한 번에 만드는 Forge 앱입니다.

| 화면 | 위치 | 하는 일 |
| --- | --- | --- |
| HDMI Log Analyzer | Jira 프로젝트 사이드바 (project page) | 로그 입력(샘플 5종 내장) → 분석 → 티켓 미리보기 → 이슈 생성 |
| HDMI Analysis | 이슈 오른쪽 패널 (issue panel) | 생성된 이슈에 저장된 분석 결과와 원본 로그 표시 |

분석은 LLM 없이 순수 함수로 돌아갑니다. 커스텀 필드나 Forge 저장소 없이 Jira 표준 필드와 이슈 속성(`hdmi-analysis`)만 씁니다.

## 로그 형식

```text
# source=Laptop-X14 gpu=iGPU fw=31.0.101
# sink=Monitor-M27Q fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="절전 복귀 후 1080p로 떨어짐"
09:14:02.120 SNK HPD state=HIGH
09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G
09:14:02.610 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT
09:14:03.210 SNK TMDS_FALLBACK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60
```

- `#` 머리줄: 기기 정보. `symptom` 은 티켓의 증상 절, 나머지는 환경 절로 들어갑니다.
- 이벤트 줄: `HH:MM:SS[.mmm] SRC|SNK 이벤트 key=value…`. 인식하는 이벤트는 `RESUME`, `HPD`, `EDID_READ`, `MODE_REQUEST`, `FRL_TRAIN`, `TMDS_FALLBACK`, `HDCP_AUTH`, `VIDEO`, `ERROR` 입니다.

## 분석 규칙

| ID | 조건 | 단계 | 제안 우선순위 |
| --- | --- | --- | --- |
| R1 HPD 스톰 | HPD 상태가 2초 안에 6번 이상 바뀜 | HPD | High |
| R2 EDID 읽기 실패 | EDID_READ 결과가 모두 OK 가 아님 | EDID | High |
| R3 FRL 실패 후 화면 없음 | FRL_TRAIN 실패 뒤 VIDEO ON 없음 | 링크 | Highest |
| R4 FRL 실패 후 TMDS 폴백 | FRL_TRAIN 실패 → TMDS_FALLBACK → VIDEO ON | 링크 | Medium |
| R5 HDCP 인증 실패 | HDCP_AUTH 결과가 OK 가 아님 | HDCP | High |
| R6 HPD 후 EDID 없음 | HPD HIGH 뒤 2초 안에 EDID_READ 없음 (R1 이면 제외) | EDID | Medium |

규칙이 없고 VIDEO ON 까지 가면 "정상"으로 보고 티켓을 만들지 않습니다.

## 만들어지는 티켓

- 이슈 유형: Bug, 없으면 Task, 그것도 없으면 첫 번째 유형
- 요약: `[HDMI] <단계>: <규칙 제목> (<포트>, <요청 모드>)` — 화면에서 고칠 수 있음
- 우선순위: 규칙의 제안값 (화면에서 바꿀 수 있음, 프로젝트에 없는 값이면 빼고 경고)
- 라벨: `hdmi`, `display-evidence`, `stage-<단계>`, `rule-<id>`
- 설명(ADF): 증상, 단계 진행, 원인 후보와 근거 줄, 환경, 재현 제안
- 이슈 속성 `hdmi-analysis`: 패널이 읽는 분석 결과 JSON (원본 로그는 앞 12,000자까지)

## 구조

```
manifest.yml               Forge 앱 정의 (project page + issue panel)
src/index.js               Forge function 진입점
src/analysis/              순수 함수: parser, stages(단계 판정), rules(규칙 6개), ticket(티켓 초안·ADF)
src/samples/               내장 샘플 로그 5종 (Simulated)
src/resolvers/             getSamples, analyzeLog, createTicket, getIssueAnalysis
src/services/jira.js       Jira REST (createmeta, 이슈 생성, 이슈 속성)
src/frontend/page.jsx      프로젝트 페이지 (UI Kit)
src/frontend/index.jsx     이슈 패널 (UI Kit)
src/frontend/AnalysisView.jsx  두 화면이 같이 쓰는 분석 결과 컴포넌트
test/                      Jest 단위 테스트 (@forge/api 목: test/forgeApiMock.js)
```

- 모든 Jira 호출은 `api.asUser()` 로 **사용자 권한**으로 실행됩니다. scope: `read:jira-work`, `write:jira-work`.
- `createTicket` 은 화면이 보낸 분석 결과를 믿지 않고 서버에서 로그를 다시 분석합니다. 화면에서는 요약과 우선순위만 받습니다.
- 런타임: `nodejs22.x`

## 개발 환경

- Node.js 22 이상
- Forge CLI: `npm install -g @forge/cli`

```bash
npm install
npm run lint   # ESLint
npm test       # Jest
```

## 배포 (직접 실행 필요)

Atlassian 계정 인증이 필요하므로 **본인 터미널에서 직접 실행**해야 합니다.

```bash
forge login
forge lint
forge deploy
# 최초 설치
forge install --product jira --site <your-site>.atlassian.net
# scope 가 바뀐 뒤 기존 설치 업그레이드 (재동의 필요)
forge install --upgrade --product jira --site <your-site>.atlassian.net
```

Jira 프로젝트 사이드바의 **HDMI Log Analyzer** 에서 샘플을 고르고 **분석** → **Jira 티켓 만들기** 를 누르면 됩니다. 만들어진 이슈를 열면 오른쪽 **HDMI Analysis** 패널에 분석 결과가 보입니다.

개발 중에는 `forge tunnel` 을 실행하면 다시 배포하지 않고도 코드 변경을 바로 확인할 수 있습니다.
