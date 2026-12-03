# HDMI Log Analyzer (Codegeist Forge Demo)

HDMI 연결 로그를 붙여넣으면 어느 단계(HPD → EDID → 링크 → HDCP → VIDEO)에서 깨졌는지 규칙으로 판정하고, **판정 게이트**에서 팀 맥락(Teamwork Graph)을 보고 "새 티켓 / 기존 티켓에 근거 추가 / 보류" 중 하나를 골라 Jira 에 반영하는 Forge 앱입니다.

| 화면 | 위치 | 하는 일 |
| --- | --- | --- |
| HDMI Log Analyzer | Jira 프로젝트 사이드바 (project page) | 로그 입력(샘플 5종 내장) → 분석 → 판정 게이트 → 새 티켓 / 근거 추가 / 보류 |
| HDMI Analysis | 이슈 오른쪽 패널 (issue panel) | 분석 결과, 원본 로그, 판정 기록, 재현 결과(Verdict) 버튼 |

분석은 LLM 없이 순수 함수로 돌아갑니다. 커스텀 필드나 Forge 저장소 없이 Jira 표준 필드와 이슈 속성(`hdmi-analysis`, `hdmi-verdict`)만 씁니다. 기본 배포에는 외부 호출(egress)이 없습니다.

## 판정 게이트

분석 뒤, Jira 에 쓰기 전에 한 번 거칩니다. 사람이 추천을 확인하거나 바꾼 뒤 눌러야 쓰기가 일어납니다.

1. **팀 맥락 (Teamwork Graph, Preview)**: 프로젝트의 최근 작업 항목 25건(`jiraSpaceWorkItems`) 중 요약이 `[HDMI] <단계>: <규칙 제목>` 으로 시작하는 열린 티켓을 중복 후보로, 프로젝트에 연결된 팀(`atlassianTeamsBySpace`)과 첫 팀의 팀원(`atlassianTeamMembers`, 최대 5명)·팀원별 HDMI 담당 수(`atlassianUserAssignedJiraWorkItems`)를 가져옵니다. 실패하거나 비면 **JQL 폴백**(같은 `stage-`·`rule-` 라벨의 열린 이슈)으로 중복 후보만 찾고 팀 칸은 숨깁니다.
2. **규칙 기반 추천**: 정상 → normal, 1순위 규칙 근거가 3줄 미만이거나 규칙이 없으면 → 보류, 중복 후보가 있으면 → 근거 추가, 아니면 → 새 티켓.
3. **Jev (선택, 기본 꺼짐)**: 판단 제공자 연결 지점 `src/services/judge.js`. Jev 가 설정되지 않으면 이 단계를 건너뜁니다 (화면에 Jev 칸도 없음). 켜져 있으면 확신도가 기준(기본 0.8) 이상인 답만 추천 기본값이 되고, 나머지는 "사람 판단 필요"로 표시합니다.
4. **실행**: 새 티켓(`createTicket`), 기존 티켓에 근거 코멘트 + 재현 횟수 +1(`addEvidence`), 보류(쓰기 없음, 더 받을 로그 안내). 서버는 로그를 다시 분석하고 **Validator** 로 근거 줄이 실제 로그에 있는지 확인한 뒤 씁니다.
5. **기록**: 이슈 속성 `hdmi-verdict` 에 결정, 추천과 같았는지, 판단 제공자(none/jev)와 Jev 답, 담당 팀, 결정한 사람(accountId)을 덧붙이고, 이슈 패널에서 Confirmed / Rejected / Needs more data 를 남깁니다.

### Jev 켜기 (보류 중)

Jev 는 TypeSafe AI 의 판단 전용 모델입니다. 켜려면 둘 다 필요합니다.

1. `manifest.yml` 의 `external.fetch.backend` 주석(`api.typesafe.ai`)을 풉니다. egress 추가는 메이저 버전 업그레이드(재동의)가 되고 Runs on Atlassian 자격을 잃습니다.
2. `forge variables set --encrypt TYPESAFE_API_KEY <키>` (선택: `JEV_MODEL`, `JEV_THRESHOLD`, `JEV_TIMEOUT_MS`)

Jev 에는 원본 로그 대신 분석 요약(단계, 규칙, 근거 줄, 후보 티켓 키·요약, 팀 이름)만 보내고 사람 이름·accountId 는 보내지 않습니다. 오류·시간 초과(기본 3초)면 그 판정만 규칙 기준으로 진행합니다. 응답의 choice·score 필드 모양은 공개 문서에 예시가 없어 여러 모양을 받아들이도록 읽습니다(`src/services/jev.js`).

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
src/analysis/              순수 함수: parser, stages(단계 판정), rules(규칙 6개), ticket(티켓 초안·ADF), validator(근거 줄 확인)
src/gate/                  순수 함수: recommend(추천·Jev 답 합치기), verdict(판정 기록)
src/samples/               내장 샘플 로그 5종 (Simulated)
src/resolvers/             getSamples, analyzeLog, getDecision, createTicket, addEvidence, getIssueAnalysis, recordOutcome
src/services/jira.js       Jira REST (createmeta, 이슈 생성, 이슈 속성, JQL 검색, 코멘트)
src/services/teamworkGraph.js  Teamwork Graph 큐레이티드 쿼리 (asUser)
src/services/judge.js      판단 제공자 연결 지점 (기본: 판단 없음)
src/services/jev.js        Jev 클라이언트 (TYPESAFE_API_KEY 가 있을 때만)
src/frontend/page.jsx      프로젝트 페이지 (UI Kit)
src/frontend/index.jsx     이슈 패널 (UI Kit)
src/frontend/AnalysisView.jsx  두 화면이 같이 쓰는 분석 결과 컴포넌트
src/frontend/DecisionGate.jsx  판정 게이트 카드
test/                      Jest 단위 테스트 (@forge/api 목: test/forgeApiMock.js)
```

- 모든 Jira·Teamwork Graph 호출은 `api.asUser()` 로 **사용자 권한**으로 실행됩니다. scope: `read:jira-work`, `write:jira-work`, `read:graph:project:jira`, `read:graph:issue:jira`, `read:graph:team:atlassian`, `read:graph:user:atlassian`. Teamwork Graph scope 가 빠지면 오류 없이 빈 결과가 오고 JQL 폴백으로 진행합니다. Teamwork Graph 는 조직 관리자 설치가 필요할 수 있습니다.
- `createTicket`·`addEvidence` 는 화면이 보낸 분석 결과를 믿지 않고 서버에서 로그를 다시 분석합니다. 화면에서는 요약·우선순위·대상 이슈 키와 기록용 판정 정보만 받습니다. `addEvidence` 는 같은 프로젝트의 이슈에만 씁니다.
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

Jira 프로젝트 사이드바의 **HDMI Log Analyzer** 에서 샘플을 고르고 **분석** → **Jira 티켓 만들기** 를 누르면 됩니다. 만들어진 이슈를 열고 제목 옆 앱 메뉴에서 **HDMI Analysis** 를 한 번 누르면 패널이 열립니다 (새 이슈마다 처음 한 번).

개발 중에는 `forge tunnel` 을 실행하면 다시 배포하지 않고도 코드 변경을 바로 확인할 수 있습니다.
