# HDMI Log Analyzer (Codegeist Forge Demo)

HDMI 연결 로그를 붙여넣으면 어느 단계(HPD → EDID → 링크 → HDCP → VIDEO)에서 깨졌는지 규칙으로 판정하고, **판정 게이트**에서 팀 맥락(Teamwork Graph)을 보고 "새 티켓 / 기존 티켓에 근거 추가 / 보류" 중 하나를 골라 Jira 에 반영하는 Forge 앱입니다.

| 화면              | 위치                                  | 하는 일                                                                                         |
| ----------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| HDMI Log Analyzer | Jira 프로젝트 사이드바 (project page) | 데모 이력 불러오기 · 로그 입력(샘플 5종 내장) → 분석 → 판정 게이트 → 새 티켓 / 근거 추가 / 보류 |
| HDMI Analysis     | 이슈 오른쪽 패널 (issue panel)        | 분석 결과, 원본 로그, 판정 기록, 재현 결과(Verdict) 버튼                                        |

분석은 LLM 없이 순수 함수로 돌아갑니다. 커스텀 필드나 Forge 저장소 없이 Jira 표준 필드와 이슈 속성(`hdmi-analysis`, `hdmi-verdict`)만 씁니다. 기본 배포에는 외부 호출(egress)이 없습니다.

## 판정 게이트

분석 뒤, Jira 에 쓰기 전에 한 번 거칩니다. 사람이 추천을 확인하거나 바꾼 뒤 눌러야 쓰기가 일어납니다.

1. **팀 맥락 (Teamwork Graph, Preview)**: 프로젝트의 최근 작업 항목 25건(`jiraSpaceWorkItems`) 중 요약이 같은 규칙 표식 `[HDMI R<n>]`(또는 이전 형식 `[HDMI] <단계>: <규칙 제목>`)으로 시작하는 열린 티켓을 중복 후보로, 프로젝트에 연결된 팀(`atlassianTeamsBySpace`)과 팀(최대 3개)별 팀원(`atlassianTeamMembers`, 최대 5명)·팀원별 HDMI 담당 수(`atlassianUserAssignedJiraWorkItems`)를 가져옵니다. 실패하거나 비면 **JQL 폴백**(같은 `stage-`·`rule-` 라벨의 열린 이슈)으로 중복 후보만 찾고 팀 칸에는 팀 연결 안내를 보여 줍니다.
   - **해결 이력 (JQL)**: 같은 `stage-` 라벨의 완료된 이슈를 최근 해결 순으로 10건까지 찾아 같은 규칙을 앞에 두고, 앞의 5건(그중 3건은 마지막 코멘트까지)과 해결자(담당자)별 건수를 보여 줍니다. 팀원이 해결한 건수가 많은 팀을 **담당 팀으로 추천**합니다(같으면 Teamwork Graph 순서).
2. **규칙 기반 추천**: 정상 → normal, 1순위 규칙 근거가 3줄 미만이거나 규칙이 없으면 → 보류, 중복 후보가 있으면 → 근거 추가, 아니면 → 새 티켓.
3. **Jev (선택, 기본 꺼짐)**: 판단 제공자 연결 지점 `src/services/judge.js`. Jev 가 설정되지 않으면 이 단계를 건너뜁니다 (화면에 Jev 칸도 없음). 켜져 있으면 확신도가 기준(기본 0.8) 이상인 답만 추천 기본값이 되고, 나머지는 "사람 판단 필요"로 표시합니다.
4. **실행**: 새 티켓(`createTicket`), 기존 티켓에 근거 코멘트 + 재현 횟수 +1(`addEvidence`), 보류(쓰기 없음, 더 받을 로그 안내). 서버는 로그를 다시 분석하고 **Validator** 로 근거 줄이 실제 로그에 있는지 확인한 뒤 씁니다.
5. **기록**: 이슈 속성 `hdmi-verdict` 에 결정, 추천과 같았는지, 판단 제공자(none/jev)와 Jev 답, 담당 팀, 결정한 사람(accountId)을 덧붙이고, 이슈 패널에서 Confirmed / Rejected / Needs more data 를 남깁니다.

### Jev 켜기 (보류 중)

Jev 는 TypeSafe AI 의 판단 전용 모델입니다. 켜려면 둘 다 필요합니다.

1. `manifest.yml` 의 `external.fetch.backend` 주석(`api.typesafe.ai`)을 풉니다. egress 추가는 메이저 버전 업그레이드(재동의)가 되고 Runs on Atlassian 자격을 잃습니다.
2. `forge variables set --encrypt TYPESAFE_API_KEY <키>` (선택: `JEV_MODEL`, `JEV_THRESHOLD`, `JEV_TIMEOUT_MS`)

Jev 에는 원본 로그 대신 분석 요약(단계, 규칙, 근거 줄, 후보 티켓 키·요약, 팀 이름)만 보내고 사람 이름·accountId 는 보내지 않습니다. 오류·시간 초과(기본 3초)면 그 판정만 규칙 기준으로 진행합니다. 응답의 choice·score 필드 모양은 공개 문서에 예시가 없어 여러 모양을 받아들이도록 읽습니다(`src/services/jev.js`).

## 원클릭 데모

- 프로젝트 페이지 **Quick start → Create demo issue (1 click)**: 기본 샘플(FRL 폴백)로 판정 게이트 없이 티켓을 만듭니다. `hdmi-demo-sample` 라벨과 설명 맨 위의 Simulated 안내가 붙습니다.
- 분석이 없는 이슈 패널의 **Load sample analysis into this issue**: 샘플 분석을 지금 이슈에 저장합니다. 이미 분석이 있으면 덮어쓰지 않고, 코멘트·판정 기록은 쓰지 않습니다.
- 두 경우 모두 저장된 분석에 `sample` 표시가 들어가 패널에 Simulated 배지가 보입니다.

## 데모 이력 (심사·시연용)

빈 사이트에서도 판정 게이트의 팀 맥락이 보이도록, 프로젝트 페이지 맨 위 **데모 이력 불러오기** 가 가상 과거 티켓(Simulated) 11건을 만듭니다. 데이터는 `src/demo/history.json` 입니다.

- 링크(FRL) 5건(해결 4, 열림 1), EDID 3건, HPD 2건, HDCP 1건. 기본 데모 샘플(FRL 폴백)은 열린 이력 티켓과 중복으로 잡혀 "근거 추가" 가 추천되고, 해결된 이력에서 "펌웨어 1.09 로 해결" 같은 조치가 보입니다.
- 요약·라벨은 앱이 만드는 티켓과 같은 형식이고, `hdmi-demo-seed-v2` 와 `seed-01`… 라벨이 붙습니다. 이미 있는 항목은 건너뛰므로 여러 번 눌러도 중복되지 않고, 중간에 끊기면 다시 눌러 이어서 만듭니다.
- 해결된 항목은 원인·조치 코멘트를 달고 완료 상태로 전환합니다(완료 전환을 못 찾으면 경고만 남김). `relates` 항목끼리는 Relates 링크를 겁니다.
- 담당자: 프로젝트에 연결된 팀 중 이름에 Link, Firmware, Source/Platform 이 들어간 팀의 팀원에게 돌아가며 맡깁니다(링크·HDCP → Link 팀, EDID·HPD → Firmware 팀, 소스 측 원인인 seed-08 → Source Platform 팀). 맞는 팀이 없으면 순서대로, 팀원이 없으면 누른 사람에게 맡깁니다.
- 기존 scope(`write:jira-work`)만 씁니다. 지우려면 JQL `labels in (hdmi-demo-seed-v2, hdmi-demo-seed)` 로 (예전 이력 포함) 찾아 삭제하세요.

### 앱이 만들 수 없는 것 (직접 준비)

1. **테스트 계정**: admin.atlassian.com → Directory → Users → Invite users 에서 `아이디+link@gmail.com` 처럼 `+` 별칭으로 초대하면 메일이 한 받은편지함으로 옵니다. Jira(필요하면 Confluence) 접근을 주고, 시크릿 창에서 가입합니다.
2. **팀**: Atlassian Home → Teams 에서 `Display Link Team`, `Display Firmware Team`, `Source Platform Team` 을 만들어 팀원을 넣고, 프로젝트에 **기여하는 팀**으로 연결합니다. 팀 연결 **뒤에** 데모 이력을 불러와야 팀원에게 나눠 맡깁니다.
3. **Confluence 진단 가이드 (선택)**: 팀원 계정으로 아래 문서를 만들고 관련 이력 티켓에 링크합니다. 지금 앱은 Confluence 를 읽지 않으며(scope 추가 = 재동의), 영상·Teamwork Graph 탐색 시연용입니다.
   - FRL link training failure triage (링크: seed-01~05)
   - EDID read failure checklist (EDID: seed-06~08)
   - HPD flicker field guide (HPD: seed-09~10)
   - HDCP and splitter compatibility (HDCP: seed-11)

심사위원 사이트에서는 버튼으로 티켓 이력·해결 코멘트·링크까지 재현되지만, 다른 팀원은 없어서 담당자는 심사위원 본인이 됩니다. 팀은 위 2번을 1분 안에 따라 하면 보입니다. 새로 만든 이슈가 Teamwork Graph 에 바로 반영되는지는 아직 확인하지 않았습니다(해결 이력은 JQL 이라 바로 보임).

## 로그 형식

```text
# source=Laptop-Wren14 gpu=iGPU fw=31.0.101
# sink=Monitor-Kite27 fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="After resuming from sleep the screen flickers, then drops to 1080p"
09:14:02.120 SNK HPD state=HIGH
09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G
09:14:02.610 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT
09:14:03.210 SRC TMDS_FALLBACK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60
```

- `#` 머리줄: 기기 정보. `symptom` 은 티켓의 증상 절, 나머지는 환경 절로 들어갑니다.
- 이벤트 줄: `HH:MM:SS[.mmm] SRC|SNK 이벤트 key=value…`. 인식하는 이벤트는 `RESUME`, `HPD`, `EDID_READ`, `MODE_REQUEST`, `FRL_TRAIN`, `TMDS_FALLBACK`, `HDCP_AUTH`, `VIDEO`, `ERROR` 입니다.

## 분석 규칙

| ID                       | 조건                                               | 단계 | 제안 우선순위 |
| ------------------------ | -------------------------------------------------- | ---- | ------------- |
| R1 HPD 스톰              | HPD 상태가 2초 안에 6번 이상 바뀜                  | HPD  | High          |
| R2 EDID 읽기 실패        | EDID_READ 결과가 모두 OK 가 아님                   | EDID | High          |
| R3 FRL 실패 후 화면 없음 | FRL_TRAIN 실패 뒤 VIDEO ON 없음                    | 링크 | Highest       |
| R4 FRL 실패 후 TMDS 폴백 | FRL_TRAIN 실패 → TMDS_FALLBACK → VIDEO ON          | 링크 | Medium        |
| R5 HDCP 인증 실패        | HDCP_AUTH 결과가 OK 가 아님                        | HDCP | High          |
| R6 HPD 후 EDID 없음      | HPD HIGH 뒤 2초 안에 EDID_READ 없음 (R1 이면 제외) | EDID | Medium        |

규칙이 없고 VIDEO ON 까지 가면 "정상"으로 보고 티켓을 만들지 않습니다.

## 만들어지는 티켓

- 이슈 유형: Bug, 없으면 Task, 그것도 없으면 첫 번째 유형
- 요약: `[HDMI R<n>] <단계>: <규칙 제목> (<포트>, <요청 모드>)` — 화면에서 고칠 수 있음. 중복 후보는 `[HDMI R4]` 같은 규칙 표식으로 찾으므로, 제목 문구가 달라도 같은 규칙이면 찾습니다
- 우선순위: 규칙의 제안값 (화면에서 바꿀 수 있음, 프로젝트에 없는 값이면 빼고 경고)
- 라벨: `hdmi`, `display-evidence`, `stage-<단계>`, `rule-<id>`
- 설명(ADF): 증상, 단계 진행, 원인 후보와 근거 줄, 환경, 재현 제안
- 이슈 속성 `hdmi-analysis`: 패널이 읽는 분석 결과 JSON (원본 로그는 앞 12,000자까지). v2부터 `timeline`(이벤트 흐름, 최대 120개)과 `validation`(근거 줄 확인 결과)이 들어갑니다. v1(이전 티켓)에는 없습니다.

## 언어

앱은 영어 전용입니다. 화면 문구, 분석 문구(규칙 제목·원인·재현 제안), 판정 사유, 티켓 본문·코멘트, 오류, 데모 이력(`src/demo/history.json`)이 모두 영어로 나옵니다. 한국어 Jira 사이트에서도 동작하도록 이슈 유형·완료 상태·이슈 링크 유형을 알아보는 패턴에는 한국어 이름도 넣어 두었습니다. 데모 이력 라벨은 `hdmi-demo-seed-v2` 로, 예전(한국어 포함) 이력을 불러온 사이트에서 다시 누르면 영어 이력을 새로 만듭니다.

## 구조

```
manifest.yml               Forge 앱 정의 (project page + issue panel)
src/index.js               Forge function 진입점
src/core/analysis/         순수 함수: parser, stages(단계 판정), rules(규칙 6개), timeline(이벤트 흐름), ticket(티켓 초안·ADF), validator(근거 줄 확인)
src/core/gate/             순수 함수: recommend(추천·Jev 답 합치기), history(해결 이력 정렬·해결자·팀 순위), verdict(판정 기록)
src/rovo/actions.js        Rovo action (읽기 전용): 로그 분석, 저장된 분석 조회
src/flows/                 runGate(판정 게이트 실행, context 없이 값만 받음 → Rovo action 에서도 재사용), record(판정 기록 저장)
src/data/samples.js        내장 샘플 로그 5종 (Simulated)
src/demo/                  데모 이력: history.json(가상 과거 티켓 11건), seed(이슈 필드·담당자 계획), loader(만들기·완료·링크)
src/resolvers/             getSamples, analyzeLog, getDecision, createTicket, addEvidence, getIssueAnalysis, recordOutcome, loadDemoHistory, createDemoIssue, loadSampleAnalysis
src/services/jira.js       Jira REST (createmeta, 이슈 생성, 이슈 속성, JQL 검색, 코멘트, 전환, 이슈 링크)
src/services/teamworkGraph.js  Teamwork Graph 큐레이티드 쿼리 (asUser)
src/services/judge.js      판단 제공자 연결 지점 (기본: 판단 없음)
src/services/jev.js        Jev 클라이언트 (TYPESAFE_API_KEY 가 있을 때만)
src/frontend/ProjectPage.jsx  프로젝트 페이지 (UI Kit)
src/frontend/IssuePanel.jsx   이슈 패널 (UI Kit)
src/frontend/AnalysisView.jsx  두 화면이 같이 쓰는 분석 결과 컴포넌트
src/frontend/DecisionGate.jsx  판정 게이트 카드 (중복 후보, 해결 이력, 담당 팀)
src/frontend/DemoHistory.jsx   데모 이력 불러오기와 팀·Confluence 준비 안내
src/frontend/QuickDemo.jsx     원클릭 데모 이슈 만들기 (판정 게이트 없이 기본 샘플로)
src/frontend/EmptyPanel.jsx    분석이 없는 이슈 패널: 샘플 분석 불러오기
test/                      Jest 단위 테스트 (@forge/api 목: test/forgeApiMock.js)
```

- 모든 Jira·Teamwork Graph 호출은 `api.asUser()` 로 **사용자 권한**으로 실행됩니다. scope: `read:jira-work`, `write:jira-work`, `read:graph:project:jira`, `read:graph:issue:jira`, `read:graph:team:atlassian`, `read:graph:user:atlassian`. Teamwork Graph scope 가 빠지면 오류 없이 빈 결과가 오고 JQL 폴백으로 진행합니다. Teamwork Graph 는 조직 관리자 설치가 필요할 수 있습니다.
- `createTicket`·`addEvidence` 는 화면이 보낸 분석 결과를 믿지 않고 서버에서 로그를 다시 분석합니다. 화면에서는 요약·우선순위·대상 이슈 키와 기록용 판정 정보만 받습니다. `addEvidence` 는 같은 프로젝트의 이슈에만 씁니다.
- 런타임: `nodejs22.x`

## 환경 설정과 배포

Forge CLI 명령은 Atlassian 계정 인증이 필요하므로 **본인 PC 터미널에서 직접 실행**합니다. 아래 옵션은 Forge CLI 16.0.0 의 `--help` 기준입니다.

### 개발·테스트 사이트

앱 배포 확인과 테스트는 공용 데모 사이트 **[one-atlas-kjct.atlassian.net](https://one-atlas-kjct.atlassian.net)** 에서 합니다. Rovo 채팅이 되는 사이트라 `HDMI Evidence Agent` 까지 확인할 수 있습니다.

- Forge 데모 사이트라 **2027-03-05 에 만료**되고 CLI 로 연장할 수 없습니다. 오래 남길 자료는 여기에 두지 마세요.
- 만료되면 `forge site provision` 으로 새 사이트를 만들고, 이 README 와 `CLAUDE.md` 의 주소를 바꾼 뒤 팀원을 다시 초대합니다.
- 설치할 때는 `--site` 로 이 주소를 지정합니다. `--demo-site` 는 명령을 실행한 사람의 데모 사이트를 고르므로 팀원에게는 다른 사이트가 잡힐 수 있습니다.

### 1. 준비물

| 항목              | 내용                                                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Node.js           | **22.x** (앱 런타임이 `nodejs22.x`, CI 도 Node 22). `node -v` 로 확인                                                              |
| Forge CLI         | `npm install -g @forge/cli` 후 `forge --version`                                                                                   |
| Atlassian 계정    | [API 토큰](https://id.atlassian.com/manage-profile/security/api-tokens) 을 미리 만들어 둡니다 (`forge login` 비밀번호 자리에 넣음) |
| Jira Cloud 사이트 | [개발·테스트 사이트](#개발테스트-사이트) 초대를 수락합니다. Teamwork Graph 를 쓰려면 조직 관리자 권한이 필요할 수 있습니다         |
| Developer Space   | 앱을 소유하는 개발자 공간. `forge developer-spaces` 로 확인                                                                        |

> **Windows**: forge 명령은 **PowerShell** 에서 실행하세요. Git Bash 에서 실행하면 저장된 로그인 정보가 지워져 `Not logged in` 이 됩니다. `npm` 명령은 어느 셸이든 괜찮습니다.

### 2. 의존성 설치

```bash
npm install
```

`prepare` 스크립트가 Husky 를 설정해 **pre-push 훅**(`npm run verify`)이 함께 설치됩니다. 훅을 건너뛰는 `git push --no-verify` 는 쓰지 마세요.

### 3. 로그인

```powershell
forge login            # 이메일과 API 토큰 입력
forge whoami           # 로그인한 계정 확인
```

### 4. 앱 ID

`manifest.yml` 의 `app.id` 는 이 프로젝트의 Developer Space 에 등록된 앱입니다.

- **협업자**: 아래 [협업자 온보딩](#협업자-온보딩) 대로 앱 기여자(contributor)로 추가되면 `app.id` 를 그대로 씁니다.
- **기여자가 아닌 사람** (포크해서 따로 쓰는 경우): `forge register` 로 자기 앱을 등록합니다. 바뀐 `app.id` 는 **커밋하지 마세요**.

### 5. 로컬 확인

| 명령                 | 하는 일                                                  |
| -------------------- | -------------------------------------------------------- |
| `npm run verify`     | 포맷 확인 → ESLint → Jest (pre-push 훅·CI 와 같음)       |
| `npm test`           | Jest 단위 테스트만                                       |
| `npm run lint`       | ESLint (`npm run lint:fix` 로 자동 수정)                 |
| `npm run format`     | Prettier 로 전체 포맷 (`npm run format:check` 는 확인만) |
| `npm run forge:lint` | `forge lint`: manifest·scope 검사                        |

커밋 전에 `npm run format` 을 돌리면 push 에서 막히지 않습니다.

### 6. 배포와 설치

```powershell
forge deploy                                       # 기본: development 환경
forge install --product jira --site one-atlas-kjct.atlassian.net    # 최초 설치
```

- **scope·egress 를 바꾼 뒤**: 다시 배포하고 기존 설치를 업그레이드해 사이트에서 재동의합니다.
  ```powershell
  forge deploy
  forge install --upgrade --product jira --site one-atlas-kjct.atlassian.net
  ```
- 권한이 늘어나는 변경은 **메이저 버전**이 올라가며, `forge deploy` 가 검증 규칙 승인을 요구하면 `forge deploy --approve MAJOR_VERSION_RULE` 로 승인합니다.
- 다른 환경은 `-e` 로 고릅니다 (`forge deploy -e production`). 기본 환경은 `forge settings list` 로 확인합니다.
- 설치 목록: `forge install list`

### 7. 개발 중 확인

```powershell
forge tunnel                    # 로컬 코드를 development 설치에 바로 연결 (재배포 불필요)
forge logs -e development --since 15m   # 최근 로그
forge logs -n 50 -g             # 최근 50줄을 호출(invocation)별로 묶어 보기
```

manifest 를 바꾼 경우에는 tunnel 만으로 반영되지 않으니 `forge deploy` 를 다시 실행합니다.

### 8. 사이트에서 써 보기

1. [개발·테스트 사이트](https://one-atlas-kjct.atlassian.net)의 Jira 프로젝트에서 **HDMI Log Analyzer** 를 엽니다.
2. (선택) 판정 게이트의 팀 맥락을 보려면 [앱이 만들 수 없는 것](#앱이-만들-수-없는-것-직접-준비) 대로 팀을 만들고 프로젝트에 **기여하는 팀**으로 연결합니다.
3. 팀 연결 **뒤에** 페이지 맨 위 **데모 이력 불러오기** 를 누릅니다 (중간에 끊기면 다시 누르면 이어서 만듦).
4. 샘플을 고르고 **분석** → 판정 게이트에서 결정 → **Jira 티켓 만들기** 를 누릅니다.
5. 만들어진 이슈를 열고 제목 옆 앱 메뉴에서 **HDMI Analysis** 를 한 번 누르면 패널이 열립니다 (새 이슈마다 처음 한 번).
6. Rovo 확인: 이슈에서 **Rovo에게 질문하기** → 채팅 위쪽 에이전트 목록에서 **HDMI Evidence Agent** 를 고르고 `Explain the HDMI analysis on this issue` 라고 묻습니다.

### 9. 제출용 설치 링크 (Codegeist)

심사위원은 자기 사이트에 앱을 설치하므로 **production 환경**을 배포하고 공유용 설치 링크를 만듭니다.

```powershell
forge deploy -e production
forge console                   # Developer console 의 앱 페이지 링크
```

Developer console 의 앱 페이지 **Distribution** 에서 공유(sharing)를 켜면 설치 링크가 나옵니다. 제출 전에 다른 사이트에서 그 링크로 직접 설치해 보고, scope 를 바꿨다면 production 도 다시 배포하세요.

## 협업자 온보딩

Forge CLI 16 에는 기여자를 추가하는 명령(`forge contributors`)이 없어 **Developer console** 에서 추가합니다.

### 앱 관리자가 할 일

1. **Developer Space 멤버 추가**: [Developer console](https://developer.atlassian.com/console/myapps/) → Developer Space → **Members** → **Add members** → 협업자의 Atlassian 계정 이메일, 역할 **Developer** → **Add**.
2. **앱 기여자 추가**: Developer console → 이 앱 → **Contributors** → **Add contributors** → 이메일, 역할 선택 → **Add**.

   | 역할      | development·커스텀 환경 배포 | production 배포 | 커스텀 개발 환경 만들기 |
   | --------- | ---------------------------- | --------------- | ----------------------- |
   | Developer | 가능                         | 불가            | 가능                    |
   | Deployer  | 가능                         | 가능            | 가능                    |
   | Viewer    | 불가                         | 불가            | 불가                    |

   일반 협업자는 **Developer**, 제출용 production 배포까지 맡길 사람만 **Deployer** 로 줍니다.

3. **개발·테스트 사이트 접근**: admin.atlassian.com → `one-atlas-kjct` → Directory → Users → **Invite users** 로 초대하고 Jira 접근을 줍니다. 협업자가 그 사이트에 직접 `forge install` 을 하려면 **사이트 관리자** 권한도 필요합니다. 없으면 관리자가 대신 설치합니다.

### 협업자가 할 일

1. 초대 메일을 수락하고, [준비물](#1-준비물)(Node 22, Forge CLI, API 토큰)을 갖춥니다.
2. 저장소를 받고 의존성을 설치합니다.
   ```powershell
   git clone https://github.com/rach-rgb/codegeist-forge-demo.git
   cd codegeist-forge-demo
   npm install
   forge login            # Windows 는 PowerShell 에서
   ```
3. **자기 개발 환경**을 만들어 기본값으로 둡니다. 같은 환경에서는 tunnel 과 배포가 한 번에 하나만 돌아, 남의 tunnel 을 끊거나 배포가 막힙니다.
   ```powershell
   forge environments create -e dev-<이름>
   forge settings set default-environment dev-<이름>
   ```
   (처음 `forge deploy` 할 때 기본 개발 환경을 물어보면 거기서 정해도 됩니다.)
4. 배포하고 개발·테스트 사이트에 설치합니다.
   ```powershell
   forge deploy
   forge install --product jira --site one-atlas-kjct.atlassian.net
   ```
5. 이후 작업은 [로컬 확인](#5-로컬-확인)·[개발 중 확인](#7-개발-중-확인)과 같습니다. push 전에 pre-push 훅이 `npm run verify` 를 돌립니다.

### 공유 설치에 미치는 영향

- 개발·테스트 사이트에 공용으로 설치된 건 **development 환경**입니다. 누가 `forge deploy -e development` 로 배포하든 그 사이트의 앱이 바로 바뀝니다. 각자 실험은 자기 환경에서 하고, development 는 합의한 코드만 배포하세요.
- scope·egress 를 바꾸면 메이저 버전이 올라가, 배포만으로는 사이트에 반영되지 않습니다. 그 사이트의 관리자가 `forge install --upgrade` 로 재동의해야 합니다.
- production 배포(제출용 링크)는 Deployer 이상만 할 수 있습니다.
