# 아키텍처

## 스택

- Atlassian Forge, 런타임 `nodejs22.x`
- UI Kit (`@forge/react`, `render: native`) + `@forge/bridge` 의 `invoke`
- 백엔드: 화면용 `@forge/resolver` 함수 하나(`resolver`, 진입점 `src/index.js` → `src/resolvers/index.js`)와 Rovo action 함수 세 개(`rovo-analyze`, `rovo-context`, `rovo-write` → `src/rovo/actions.js`)
- Atlassian API: Jira REST v3, Teamwork Graph(GraphQL, Preview). 모두 Forge의 Atlassian API(`api.asUser()`, 사용자 권한)를 통해 호출
- 외부 네트워크 경계: Forge Runtime은 제3자 외부 egress 도메인을 선언하지 않음(Runs on Atlassian 자격 유지). 단, `rovo:mcp`를 통해 허용된 외부 AI 클라이언트가 연결해 읽기 전용 분석 결과를 조회할 수 있으므로, 모든 데이터가 외부로 절대 전달되지 않는다는 의미는 아님
- 문구: 영어 전용. 화면·티켓 본문·오류 문구는 쓰는 코드 옆에 두고, 단계·상태·규칙·결정·재현 결과처럼 키가 정해진 문구는 `core/` 의 맵 하나에만 둡니다. 한국어 Jira 사이트의 이름(이슈 유형, 완료 상태, 이슈 링크 유형)을 알아보는 패턴에만 한국어가 남습니다
- 도구: ESLint 9 (flat config, `eslint-plugin-react` 가 10 을 지원하지 않아 9 고정), Jest 30 + babel-jest (babel 설정은 `package.json` 안에 인라인. 루트 babel 설정 파일은 Forge 번들링에 영향을 줄 수 있어 두지 않음)
- 포맷: Prettier (`.prettierrc.json`: 작은따옴표, trailing comma, 100자, LF)
- CI: GitHub Actions `npm ci → npm run verify` (Node 22). Husky `pre-push` 훅도 `npm run verify` (포맷 검사 + lint + 테스트)를 돌립니다

## Forge 모듈 (`manifest.yml`)

| 모듈               | key                      | 화면                           | 하는 일                                                                                                                                                                                                    |
| ------------------ | ------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jira:projectPage` | `hdmi-log-analyzer-page` | `src/frontend/ProjectPage.jsx` | 데모 이력 불러오기, 로그 입력(샘플 6종) → 분석 → 판정 게이트 → 새 티켓 / 근거 추가 / 보류                                                                                                                  |
| `jira:issuePanel`  | `hdmi-analysis-panel`    | `src/frontend/IssuePanel.jsx`  | 빈 이슈면 설명·코멘트에 붙인 로그 분석 또는 샘플 분석 불러오기, 저장된 분석 결과, 원본 로그, 판정 기록, 재현 결과(Verdict) 버튼, 원인 확정. 원인 티켓이면 그 원인                                          |
| `rovo:agent`       | `hdmi-evidence-agent`    | Rovo 채팅                      | 아래 action 세 개로 분석 → 관련 티켓 확인 → (사용자 동의 후) 티켓 생성·근거 추가                                                                                                                           |
| `rovo:mcp`         | `hdmi-evidence-mcp`      | 외부 MCP 클라이언트            | 읽기 전용 action 두 개(`analyze-hdmi-log`, `find-related-context`)만 노출                                                                                                                                  |
| `action`           | `analyze-hdmi-log`       | 없음 (`rovo-analyze`)          | 로그·샘플·이슈 분석(저장된 분석이 없으면 이슈 설명·코멘트에 붙인 로그), 또는 `edidHex` 만으로 EDID 지원 모드 확인. 쓰지 않음                                                                               |
| `action`           | `find-related-context`   | 없음 (`rovo-context`)          | 판정 게이트 실행: 열린 중복, 해결 이력, 알려진 원인, 담당 팀, 추천. 쓰지 않음                                                                                                                              |
| `action`           | `create-or-add-evidence` | 없음 (`rovo-write`)            | 새 티켓 또는 근거 추가. 기본은 꺼짐이고 `ROVO_WRITE_ENABLED=true` 일 때만 씀. 서버 판정 게이트가 `new` 면 새 티켓(추천 담당자에게 배정), `add` 면 열린 중복 후보에 근거 추가. `hold`·`normal` 은 쓰지 않음 |

`jira:entityProperty`(`hdmi-resolution-index`)는 원인 확정 속성 `hdmi-resolution` 의 원인 티켓 키·분류·단계·싱크 모델·싱크 펌웨어·고객사를 색인해 JQL 로 찾을 수 있게 합니다(예: `issue.property[hdmi-resolution].category = "cable"`). 앱의 검색은 이 색인이 아니라 라벨로 합니다.

`manifest.yml` 에서 모듈의 `resource` 값(`project-page`, `issue-panel`)이 `resources` 의 key 를 가리키고, 그 key 의 `path` 가 화면 파일입니다. 두 화면 모듈은 같은 `resolver` 함수를 씁니다. Rovo action 은 화면 리졸버와 같은 `flows/` 를 불러 같은 분석·판정·쓰기를 합니다.

새 이슈에서는 이슈 패널이 자동으로 열리지 않습니다. 이슈 제목 옆 앱 메뉴에서 **HDMI Analysis** 를 한 번 눌러야 합니다.

## 리졸버 (`src/resolvers/handlers.js`)

| 이름                 | 호출 화면 | 쓰기                                                           | 설명                                                                                                                                                                                                                                |
| -------------------- | --------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getSamples`         | 페이지    | 없음                                                           | 내장 샘플 로그 (`src/data/samples.js`)                                                                                                                                                                                              |
| `analyzeLog`         | 페이지    | 없음                                                           | 분석 결과 + 티켓 초안 + 우선순위 목록. 로그 없이 EDID 만 넣으면(hex 블록 또는 이벤트 줄 없는 `# edid=` 머리줄) 디스플레이 정보와 모드별 가능 여부, 머리줄 기기 정보(`edidOnly`)                                                     |
| `getDecision`        | 페이지    | 없음                                                           | 판정 게이트: 규칙 추천 + TWG/JQL 맥락 + 해결 이력 + 알려진 원인(같은 단계의 원인 확정 티켓을 원인별로 묶음)                                                                                                                         |
| `createTicket`       | 페이지    | 이슈 생성, 속성 2개                                            | 서버에서 판정 게이트를 다시 돌려 권고가 새 티켓이 아니면 사람이 권고를 바꿨다는 표시(`override`)가 있어야 진행(아니면 새 판정 결과와 함께 거절). 재분석·Validator 후 이슈 생성, `hdmi-analysis`·`hdmi-verdict`(서버 권고 기준) 저장 |
| `addEvidence`        | 페이지    | 코멘트, `hdmi-verdict`, (없을 때) `hdmi-analysis`              | 같은 프로젝트 이슈에만. `createTicket` 과 같은 서버 판정 게이트 확인(권고가 근거 추가가 아니면 `override` 필요). 근거 코멘트 + 재현 횟수 +1. 분석이 없는 티켓(데모 이력 등)이면 이번 분석을 저장해 패널이 보이게 함                 |
| `getIssueAnalysis`   | 패널      | 없음                                                           | 분석·판정 기록·원인 확정(`hdmi-resolution`)·원인 티켓(`hdmi-cause`) 속성을 읽음. 분석이 없으면 설명·최근 코멘트에서 찾은 로그나 EDID 의 요약도 돌려줌. 이슈 완료 여부(`done`)도 돌려줘 완료됐는데 원인 확정이 없으면 패널이 안내함  |
| `getKnownCauses`     | 패널      | 없음                                                           | 이 프로젝트의 원인 티켓 목록 (라벨 `hdmi-known-cause`)                                                                                                                                                                              |
| `confirmRootCause`   | 패널      | 원인 티켓(새 원인일 때), `hdmi-resolution`, 라벨, 링크, 코멘트 | 원인 확정. 단계·규칙·기기 정보는 이슈에 저장된 분석에서 서버가 읽음. 저장 뒤 라벨·링크·코멘트 실패는 경고로 알림                                                                                                                    |
| `loadSampleAnalysis` | 패널      | `hdmi-analysis`                                                | 원클릭 데모: 분석이 없는 이슈에만 샘플 분석을 Simulated 표시와 함께 저장. 그 밖에는 쓰지 않음                                                                                                                                       |
| `analyzeIssueLog`    | 패널      | `hdmi-analysis`                                                | 분석이 없는 이슈에만, 설명·최근 코멘트에 붙인 로그를 서버가 다시 읽어 분석하고 저장. EDID 만 있으면 저장하지 않고 디스플레이 점검 결과만 돌려줌                                                                                     |
| `recordOutcome`      | 패널      | `hdmi-verdict`, 코멘트                                         | Confirmed / Rejected / Needs more data                                                                                                                                                                                              |
| `countDemoTickets`   | 페이지    | 없음                                                           | 데모 값을 채우기 전 지워질 데모 티켓 수 (확인 문구용)                                                                                                                                                                               |
| `deleteDemoTickets`  | 페이지    | 데모 티켓 삭제                                                 | 이전 데모 티켓 삭제. 하나라도 실패하면 오류 (권한 없음은 "Delete issues" 권한 안내)                                                                                                                                                 |
| `loadDemoHistory`    | 페이지    | 이슈·코멘트·전환·링크·속성                                     | 데모용 원인 티켓과 가상 과거 티켓 생성, 해결된 티켓에 원인 확정 기록 (`src/demo/`). 삭제는 하지 않음 (화면이 먼저 위 삭제를 부름)                                                                                                   |

리졸버는 성공 시 결과 객체, 실패 시 `{ error: '<사람이 읽을 문장>' }` 을 돌려줍니다(예외를 던지지 않음). 부분 실패는 `warnings: string[]` 로 함께 돌려줍니다. 서비스 함수(`src/services/*`)도 같은 `{ error }` 모양을 씁니다.

## 폴더 구조와 레이어

```
src/index.js            Forge function 진입점 (resolvers 의 handler 재노출)
src/resolvers/          invoke 이름 등록(index.js)과 핸들러(handlers.js). Forge context 를 읽는 유일한 레이어
src/core/constant/      순수: 둘 이상의 파일이 쓰는 상수(단계, 규칙 id, 재현 결과, HDMI 한도·FRL 표, 어댑터, 하드웨어 선택값, 머리줄 이름, 케이스 상태, 단계 그림 색, 판정 값, 티켓 라벨, Jira 키 형식, 화면 호출 이름)
src/core/analysis/      순수: solution(Rovo/MCP 응답 모양: 진단·가드레일·다음 도구), parser, stages, rules, timeline, ticket(초안·코멘트), adf(ADF 조립 도우미), validator, index(analyzeLog, analyzeAndValidate), edid(EDID 해석), bandwidthMatrix(대역폭·재현 레시피), signalTelemetry(연결 구성·보고된 신호 상태 점검: 항목마다 로그에 보고됨·추론·없음 표시), hypotheses·causalValidator(가설·인과 주장 검사), enriched(deriveEnrichedAnalysis: 위 부가 정보와 오류 위치(첫 실패 줄·직전 계기)를 모음. 화면·티켓 본문·Rovo/MCP 가 함께 씀)
src/core/gate/          순수: recommend(추천·중복 매칭), history(해결 이력·팀 순위), verdict(판정 기록 모양), knowledge(원인 확정 모양·알려진 원인 묶기), guide(일반 사용자 안내·검색 실패·원인 고르기), gateFlow(흐름 그림·설명)
src/flows/              서비스를 불러 한 업무를 끝내는 흐름: runGate(판정 게이트), tickets(새 티켓·근거 추가), issueLog(이슈 설명·코멘트에서 로그 찾기), record(판정 기록 읽기·쓰기), knowledge(원인 티켓 목록·원인 확정·알려진 원인 찾기)
src/rovo/               Rovo action 진입점(actions.js: 입력 고르기·검사). 리졸버처럼 flows·core 를 불러 씀
src/services/           외부 호출: jira.js(REST), teamworkGraph.js(GraphQL)
src/demo/               데모 이력: history.json(데이터), seed.js(순수: 이슈 필드·담당자 계획), loader.js(Jira 쓰기), reset.js(데모 티켓 세기·삭제)
src/data/samples.js     내장 샘플 로그 6종 (Simulated)과 id 목록·기본 샘플·조회 함수
src/frontend/           UI Kit 화면 (파일별 역할은 아래 "프런트엔드 화면" 절)
src/frontend/constant/  화면 전용 상수: Lozenge 색 (appearance.js), 로그 선택 항목 (logSource.js)
src/frontend/format.js  화면 공용 시각 표시 함수
test/                   Jest 단위 테스트. @forge/api 는 test/forgeApiMock.js 로 목. test/fixtures/ 는 테스트 입력(PC 리포트 형식)
tools/pc-report/        Forge 번들 밖의 Windows PowerShell 스크립트. PC·디스플레이 사양, EDID, 최근 하루의 절전 복귀·드라이버 복구 이벤트를 앱 로그 형식(# capture=pc-windows)으로 만들어 클립보드에 복사
```

레이어 정의 (의존은 위에서 아래로만):

| 레이어       | 정의                                                                                 | 규칙                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `frontend/`  | 화면. `invoke` 로 리졸버만 부름                                                      | Jira·Forge 서버 API 를 직접 부르지 않음                                                                                       |
| `resolvers/` | 화면과 서버의 경계                                                                   | Forge `context` 를 읽는 유일한 곳. 읽은 값을 풀어 flows·core 에 넘기고 결과·오류를 화면 형태로 돌려줌                         |
| `flows/`     | `services/` 를 불러 **한 가지 업무**(판정 게이트 실행, 판정 기록 저장)를 끝내는 흐름 | `context` 를 모르고 값(프로젝트 키, 로그 등)만 받음. 그래서 리졸버와 Rovo action 이 같이 부름. 판단 규칙 자체는 `core/` 에 둠 |
| `services/`  | 외부 시스템 하나당 얇은 클라이언트: Jira REST, Teamwork Graph                        | 호출·응답 변환만. 업무 판단과 문구를 넣지 않음. `@forge/api` 는 여기서만                                                      |
| `core/`      | 입력만으로 결과가 정해지는 순수 함수: 분석(`analysis/`)과 판정 규칙(`gate/`)         | `@forge/api`·I/O 금지. 테스트를 가장 많이 둠                                                                                  |

- `demo/` 는 데모 이력 기능 한 묶음입니다: `history.json`(데이터), `seed.js`(순수), `loader.js`(Jira 쓰기 흐름), `reset.js`(데모 티켓 세기·삭제). 데모 값을 채우기 전 삭제 대상은 `core/constant/demo.js` 의 `DEMO_LABELS` 라벨이 붙은 티켓뿐이며, 사용자가 만든 티켓은 지우지 않습니다. 삭제는 사용자 권한으로 하므로 프로젝트의 "이슈 삭제" 권한이 필요하고, `write:jira-work` 범위 안입니다. 데모 코드를 제출 전에 한 폴더에서 보거나 뺄 수 있습니다. 샘플 로그(`data/samples.js`)는 입력 예시 값이라 따로 둡니다.
- `demo/seed.js` 도 `@forge/api` 를 가져오지 않는 순수 함수입니다.
- 이슈 패널은 머리줄 이름(`headerLabel`)을 `core/analysis/ticket.js` 에서 가져오므로, `core/` 는 화면 번들에도 들어갈 수 있게 Node 전용 모듈을 가져오지 않습니다.
- Teamwork Graph 쿼리 이름·필드는 `services/teamworkGraph.js` 에만 둡니다(Preview 라 바뀌면 여기만 고침). 작업 항목 목록은 한 번에 25건씩 커서로 최대 4페이지(100건)까지 읽습니다.
- 지식 그래프(원인 티켓과 원인 확정)의 설계와 결정은 [knowledge-graph.md](knowledge-graph.md) 에 있습니다.

## 상수 (`src/core/constant/`, `src/frontend/constant/`)

둘 이상의 파일이 쓰는 값은 로직 파일 안에 두지 않고 상수 파일 한 곳에서만 정의합니다. 한 파일에서만 쓰는 값은 그 파일 맨 위에 둡니다.

| 파일                              | 담는 값                                                                                                                                                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/constant/stages.js`         | 단계 id(`STAGE`), 이름, 상태 값(`STAGE_STATUS`), 상태 문구(`STATUS_TEXT`), 로그 출처(`CAPTURE`: 머리줄 `# capture=`)별로 볼 수 있는 단계와 보류 안내, 신호 점검 근거 수준(`SIGNAL_BASIS`), 신호 선 이름(`SIGNAL_NAMES`) |
| `core/constant/rules.js`          | 규칙 id(`RULE_ID`), 우선순위(`PRIORITY`)와 순서, HPD 폭주·EDID 대기 기준값                                                                                                                                              |
| `core/constant/verdict.js`        | 분석 판정 값(`VERDICT`)                                                                                                                                                                                                 |
| `core/constant/labels.js`         | 사례 티켓 공통 라벨(`BASE_LABELS`)과 단계·규칙 라벨 만드는 함수                                                                                                                                                         |
| `core/constant/jira.js`           | 이슈 키·프로젝트 키 형식                                                                                                                                                                                                |
| `core/constant/invoke.js`         | 화면이 서버 함수를 부르는 이름(`INVOKE`). 화면과 `resolvers/index.js` 가 같이 씀                                                                                                                                        |
| `core/constant/outcomes.js`       | 재현 결과 키(`OUTCOME`)와 이름                                                                                                                                                                                          |
| `core/constant/hdmi.js`           | HDMI 1.4/2.0 한도, FRL 표(코드·이름·Gbps 한 목록), 기본 모드, 기본 CEC 주소                                                                                                                                             |
| `core/constant/adapters.js`       | 어댑터 종류(`ADAPTER_KINDS`)와 id. 로그 헤더 `adapter=` 에는 id 를 적음                                                                                                                                                 |
| `core/constant/hardware.js`       | 케이블·발생 빈도·발생 시점 선택값, 선택 안 함(`AUTO`), 고객사 입력 한도, 케이블 판정 상태, 인증 케이블 여부(`isCertifiedCable`)                                                                                         |
| `core/constant/knowledge.js`      | 원인 티켓·원인 확정 라벨, 원인 티켓 요약 표식, 원인 분류 키와 이름, 기기 정보 일치 이름                                                                                                                                 |
| `core/constant/headers.js`        | 머리줄 키 이름. 키 순서가 곧 화면 표시 순서                                                                                                                                                                             |
| `core/constant/cases.js`          | Jira 상태 카테고리 키, 상태 이름을 모를 때의 문구                                                                                                                                                                       |
| `core/constant/diagramPalette.js` | 단계 그림(SVG) 색                                                                                                                                                                                                       |
| `core/constant/storage.js`        | 이슈 속성 키(`ANALYSIS_PROPERTY`, `VERDICT_PROPERTY`, `CAUSE_PROPERTY`, `RESOLUTION_PROPERTY`)와 원본 로그 저장 한도(`STORED_LOG_CHARS`)                                                                                |
| `core/constant/demo.js`           | 데모 티켓 라벨(`SEED_LABEL`, `DEMO_ISSUE_LABEL`)과 삭제 대상 목록(`DEMO_LABELS`)                                                                                                                                        |
| `frontend/constant/logSource.js`  | 로그 선택 목록의 랜덤 로그 항목 값·이름, 기본 시드                                                                                                                                                                      |
| `frontend/constant/appearance.js` | 상태·우선순위·케이스 단계 → Lozenge 색                                                                                                                                                                                  |

어댑터 판정은 `core/analysis/signalTelemetry.js` 의 `adapterKindOf`(이전 형식으로 저장된 라벨 문자열도 같은 종류로 읽음)와 `adapterStepFromHint`(로그의 `pcon=` 힌트) 두 곳에서만 합니다.

## 프런트엔드 화면 (`src/frontend/`)

진입 파일은 `ProjectPage.jsx`(`jira:projectPage`)와 `IssuePanel.jsx`(`jira:issuePanel`) 두 개입니다. 둘이 `invoke` 로 리졸버를 부르고 상태를 들고 있으며, 분석 결과를 그리는 화면은 공용 `AnalysisView.jsx` 하나를 같이 씁니다. `AnalysisView` 는 `StageDiagram` 을 렌더하고, 프로젝트 페이지에는 판정 게이트, 하드웨어 선택, EDID 추출 안내, 케이스 확인서가 더 붙습니다. 이슈 패널에는 재현 결과 기록(`VerdictSection`)과 원인 확정(`RootCause`)이 붙습니다. 연결 구성·핀 점검·대역폭 같은 부가 정보는 `core/analysis/enriched.js` 가 계산하고, 티켓 본문·근거 코멘트·Rovo 응답도 같은 함수를 씁니다.

데모 이력을 지우거나 만들면(`DemoHistory` → `onChanged`) 프로젝트 페이지는 열린 판정 게이트를 다시 실행합니다. 지워진 티켓 키가 근거 추가 대상에 남지 않게 하려는 것입니다.

프로젝트 페이지의 1단계(로그 입력)는 케이블 등급·길이·어댑터·발생 빈도·발생 시점 선택과 고객사 이름 입력(`HardwareContextPicker`)을 함께 받고, 분석은 선택값이 반영된 로그로 실행합니다. 2단계는 원인과 다음 할 일(규칙의 `userText`), 연결 단계 그림, 문제가 처음 나타난 로그 한 줄을 보여 주고, Show report 를 누르면 로그에서 확인한 내용, 디스플레이 정보, 재현 방법이 나옵니다. 맨 위 `ExpertModeToggle`(Expert mode, 기본 켜짐)은 단계 이름과 Report 의 표기를 바꿉니다. 켜면 기술 단계 이름, 일치한 규칙 제목, 근거 로그 줄, 실패 코드, 신호 표의 수치가 보이고, 끄면 쉬운 단계 이름, 쉬운 말과 로그 줄 번호만 보입니다. 이슈 패널은 항상 켜짐입니다.

**같은 화면을 두 번 구현하지 않습니다.** 분석 결과는 `AnalysisView`, 단계 그림은 `StageDiagram`, 에러 박스는 `ErrorMessage` 한 곳에만 있고, 단계 상태 문구는 `core/constant/stages.js` 의 `STATUS_TEXT`, 색은 `core/constant/diagramPalette.js` 의 `STATUS_PALETTE` 에서만 가져옵니다. 새 화면을 만들기 전에 아래 표에 이미 있는지 확인합니다.

| 파일                        | 역할                                                                                                                                                                                                                                                                                                                                  | 부르는 리졸버                                              | 렌더하는 곳                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------- |
| `ProjectPage.jsx`           | 프로젝트 페이지 진입. 로그 입력, 분석, 케이스 확인서 데이터 조립                                                                                                                                                                                                                                                                      | `getSamples`, `analyzeLog`, `getDecision`, `createTicket`  | `jira:projectPage`            |
| `IssuePanel.jsx`            | 이슈 패널 진입. 저장된 분석, 로그 머리줄, 원본 로그, 판정 기록과 재현 결과 버튼(`VerdictSection`), 원인 확정(`RootCause`), 완료됐는데 원인 확정이 없으면 맨 위 안내. 분석이 없으면 `EmptyPanel` (판정 기록이 있으면 그 아래에 계속 보임). 원인 티켓이면 그 원인만(`CauseTicket`)                                                      | `getIssueAnalysis`, `recordOutcome`                        | `jira:issuePanel`             |
| `RootCause.jsx`             | 원인 확정: 기존 원인 티켓을 고르거나 새 원인(제목·분류), 대책, 수정 검증 여부, 미완료 티켓이면 완료 전환 체크박스. props `resolution`, `categories`, `done`, `onSaved`                                                                                                                                                                | `getKnownCauses`, `confirmRootCause`                       | `IssuePanel`                  |
| `AnalysisView.jsx`          | 공용 분석 결과 화면: 원인과 다음 할 일, 연결 단계, 문제 로그 한 줄, Show report 버튼. props `analysis`, `rawText`, `expertMode`. 계산은 `core/analysis/enriched.js` 의 `deriveEnrichedAnalysis`                                                                                                                                       | 없음                                                       | `ProjectPage`, `IssuePanel`   |
| `AnalysisReport.jsx`        | Report: 로그에서 확인한 내용(일치한 문제, 근거 줄, 영상 모드, 케이블이 알려 준 식별값, 신호 표(`SignalTable.jsx`)), 디스플레이 정보(`EdidCheck.jsx`), 재현 방법. props `analysis`, `enriched`, `expert`                                                                                                                               | 없음                                                       | `AnalysisView`                |
| `SignalTable.jsx`           | HDMI 신호 선 표(Signal, State, Note): 문제 있는 신호를 위에. Expert 꺼짐은 쉬운 말, 켜짐은 수치. props `pinChecks`, `expert`                                                                                                                                                                                                          | 없음                                                       | `AnalysisReport`              |
| `StageDiagram.jsx`          | 프로토콜 단계 SVG 한 장. props `stages`, `firstFail`, `plain`                                                                                                                                                                                                                                                                         | 없음                                                       | `AnalysisView`                |
| `DecisionGate.jsx`          | "Next step" 카드: 두 탭(`GateGuide`, `GateFlow`)과 결정 선택, 근거 추가(`AddEvidence`). props `text`, `analysis`, `gate`, `decision`, `onDecisionChange`, `onEvidenceAdded`, `onGateChanged`                                                                                                                                          | `addEvidence`                                              | `ProjectPage`                 |
| `GateGuide.jsx`             | "What to do" 탭: 해결책(없으면 안내 한 줄)과 티켓이 가게 될 곳(팀 또는 합류할 티켓). props `guide`                                                                                                                                                                                                                                    | 없음                                                       | `DecisionGate`                |
| `GateFlow.jsx`              | "How we decided" 탭: 추천 요약과 이유, 다섯 칸 흐름 그림, 근거 티켓 링크. props `analysis`, `gate`                                                                                                                                                                                                                                    | 없음                                                       | `DecisionGate`                |
| `GateProblems.jsx`          | 판정 게이트 검색이 실패했을 때의 경고. props `problems`                                                                                                                                                                                                                                                                               | 없음                                                       | `GateGuide`, `GateFlow`       |
| `CollectChecklist.jsx`      | "Collect more logs" 체크리스트: 더 모아야 할 로그를 항목별로 보여 줌. props `items`                                                                                                                                                                                                                                                   | 없음                                                       | `GateGuide`, `DecisionGate`   |
| `TicketPreview.jsx`         | 티켓 미리보기(판정 게이트 안에서는 "Next step" 의 하위 절, 게이트가 없으면 "3. Ticket preview"): 요약·우선순위·담당자 수정, 티켓 설명에 들어갈 절 목록, 티켓 만들기. props `text`, `draft`, `priorities`, `gate`, `inGate`, `onCreated`, `onGateChanged`                                                                              | `createTicket`                                             | `ProjectPage`                 |
| `ExpertModeToggle.jsx`      | Expert mode 전환 스위치. props `isChecked`, `onChange`                                                                                                                                                                                                                                                                                | 없음                                                       | `ProjectPage`                 |
| `HardwareContextPicker.jsx` | 케이블 등급·길이·어댑터·발생 빈도·발생 시점 선택과 고객사 이름 입력(Customer details). 선택값은 `applyHardwareContextOverrides` 가 로그 머리줄에 덧붙임(어댑터는 id). 선택지는 `core/constant/hardware.js`·`adapters.js`. props `picks`, `text`, `isDisabled`, `onChange`                                                             | 없음                                                       | `ProjectPage`                 |
| `LogInput.jsx`              | 프로젝트 페이지 "1. Log input": Check my PC / Try sample 탭, 로그 입력 칸, Check my PC 의 증상 입력, 입력 경고(PC 리포트가 아닐 때, 너무 긴 로그), Analyze 버튼. props `samples`, `tab`, `sampleId`, `text`, `analyzing`, `analyzed`, `error`, `onPickTab`, `onPickSample`, `onTextChange`, `symptom`, `onSymptomChange`, `onAnalyze` | 없음                                                       | `ProjectPage`                 |
| `LogSource.jsx`             | 탭 내용: PC 리포트 스크립트 받기·실행 명령·안전 안내(`PcLogSteps`), 증상으로 고르는 내장 샘플 6종(`SamplePicker`). 탭 값은 `frontend/constant/logSource.js`                                                                                                                                                                           | 없음                                                       | `LogInput`                    |
| `EdidCheck.jsx`             | 디스플레이 정보(`EdidSection`, 분석 화면과 공용)와 EDID 만 넣었을 때의 결과(`EdidOnlyResult`: 모드별 가능 여부). props `edid` / `edidOnly`                                                                                                                                                                                            | 없음                                                       | `AnalysisView`, `ProjectPage` |
| `CaseConfirmation.jsx`      | 티켓·근거 발행 직후의 케이스 확인서와 공유용 텍스트(`buildCaseConfirmationText`). props `confirmation`                                                                                                                                                                                                                                | 없음                                                       | `ProjectPage`                 |
| `DemoActionButton.jsx`      | 데모 값을 채우는 버튼 공용: 지워질 데모 티켓 수를 보여 주고 승인을 받은 뒤에만 실행. props `label`, `action`, `onResult`, `onDataChanged`(지웠거나 만들었을 때)                                                                                                                                                                       | `countDemoTickets`, `deleteDemoTickets`, props 의 `action` | `DemoHistory`                 |
| `DemoHistory.jsx`           | 데모 이력 불러오기. props `onChanged`                                                                                                                                                                                                                                                                                                 | `loadDemoHistory`                                          | `ProjectPage`                 |
| `EmptyPanel.jsx`            | 분석이 없는 이슈: 설명·코멘트에서 찾은 로그 분석(EDID 만 있으면 디스플레이 점검), 샘플 분석 불러오기                                                                                                                                                                                                                                  | `analyzeIssueLog`, `loadSampleAnalysis`                    | `IssuePanel`                  |
| `ErrorMessage.jsx`          | 모든 화면이 쓰는 에러 박스                                                                                                                                                                                                                                                                                                            | 없음                                                       | 위 화면 전반                  |
