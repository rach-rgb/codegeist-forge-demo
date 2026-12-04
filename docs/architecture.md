# 아키텍처

## 한 줄 요약

HDMI 연결 로그를 붙여넣으면 규칙으로 어느 단계(HPD → EDID → 링크 → HDCP → VIDEO)에서 깨졌는지 판정하고, **판정 게이트**에서 팀 맥락(Teamwork Graph, 해결 이력)을 보여 준 뒤 사람이 고른 결정(새 티켓 / 기존 티켓에 근거 추가 / 보류)대로 Jira 에 씁니다. 분석은 LLM 없이 순수 함수로 돌아가고, 기본 배포에는 외부 호출(egress)이 없습니다.

## 스택

- Atlassian Forge, 런타임 `nodejs22.x`
- UI Kit (`@forge/react`, `render: native`) + `@forge/bridge` 의 `invoke`
- 백엔드: `@forge/resolver` 함수 하나(`resolver`, 진입점 `src/index.js` → `src/resolvers/index.js`)
- 외부 API: Jira REST v3, Teamwork Graph(GraphQL, Preview). 모두 `api.asUser()` (사용자 권한)
- 선택: Jev (TypeSafe AI 판단 전용 모델). 기본 꺼짐, egress 선언 없음
- 문구: `src/i18n/` 카탈로그(en/ko). 서버는 요청한 사람의 locale(화면이 보낸 `payload.locale`, 없으면 Forge `context.locale`, 모르면 영어)로 오류·추천 사유·티켓 본문을 만들고, 화면은 `useI18n()` (`src/frontend/i18n.js`)으로 같은 카탈로그를 씁니다
- 도구: ESLint 9 (flat config, `eslint-plugin-react` 가 10 을 지원하지 않아 9 고정), Jest 30 + babel-jest (babel 설정은 `package.json` 안에 인라인. 루트 babel 설정 파일은 Forge 번들링에 영향을 줄 수 있어 두지 않음)
- 포맷: Prettier (`.prettierrc.json`: 작은따옴표, trailing comma, 100자, LF)
- CI: GitHub Actions `npm ci → npm run verify` (Node 22). Husky `pre-push` 훅도 `npm run verify` (포맷 검사 + lint + 테스트)를 돌립니다

## Forge 모듈 (`manifest.yml`)

| 모듈               | key                      | 화면                           | 하는 일                                                                                   |
| ------------------ | ------------------------ | ------------------------------ | ----------------------------------------------------------------------------------------- |
| `jira:projectPage` | `hdmi-log-analyzer-page` | `src/frontend/ProjectPage.jsx` | 데모 이력 불러오기, 로그 입력(샘플 5종) → 분석 → 판정 게이트 → 새 티켓 / 근거 추가 / 보류 |
| `jira:issuePanel`  | `hdmi-analysis-panel`    | `src/frontend/IssuePanel.jsx`  | 저장된 분석 결과, 원본 로그, 판정 기록, 재현 결과(Verdict) 버튼                           |

`manifest.yml` 에서 모듈의 `resource` 값(`project-page`, `issue-panel`)이 `resources` 의 key 를 가리키고, 그 key 의 `path` 가 화면 파일입니다. 두 화면 모듈은 같은 `resolver` 함수를 씁니다.

새 이슈에서는 이슈 패널이 자동으로 열리지 않습니다. 이슈 제목 옆 앱 메뉴에서 **HDMI Analysis** 를 한 번 눌러야 합니다.

## 리졸버 (`src/resolvers/handlers.js`)

| 이름               | 호출 화면 | 쓰기                   | 설명                                                                        |
| ------------------ | --------- | ---------------------- | --------------------------------------------------------------------------- |
| `getSamples`       | 페이지    | 없음                   | 내장 샘플 로그 (`src/data/samples.js`)                                      |
| `analyzeLog`       | 페이지    | 없음                   | 분석 결과 + 티켓 초안 + 우선순위 목록                                       |
| `getDecision`      | 페이지    | 없음                   | 판정 게이트: 규칙 추천 + TWG/JQL 맥락 + 해결 이력 + (선택) Jev              |
| `createTicket`     | 페이지    | 이슈 생성, 속성 2개    | 서버에서 재분석·Validator 후 이슈 생성, `hdmi-analysis`·`hdmi-verdict` 저장 |
| `addEvidence`      | 페이지    | 코멘트, `hdmi-verdict` | 같은 프로젝트 이슈에만. 근거 코멘트 + 재현 횟수 +1                          |
| `getIssueAnalysis` | 패널      | 없음                   | 이슈 속성 두 개를 읽음                                                      |
| `recordOutcome`    | 패널      | `hdmi-verdict`, 코멘트 | Confirmed / Rejected / Needs more data                                      |
| `loadDemoHistory`  | 페이지    | 이슈·코멘트·전환·링크  | 데모용 가상 과거 티켓 11건 생성 (`src/demo/`, 이미 있는 항목은 건너뜀)      |

리졸버는 성공 시 결과 객체, 실패 시 `{ error: '<사람이 읽을 문장>' }` 을 돌려줍니다(예외를 던지지 않음). 부분 실패는 `warnings: string[]` 로 함께 돌려줍니다. 서비스 함수(`src/services/*`)도 같은 `{ error }` 모양을 씁니다.

### 신뢰 경계

- 모든 리졸버는 `resolvers/index.js` 에서 `withLocale` 로 감싸 요청한 사람의 언어로 실행됩니다.
- `createTicket`·`addEvidence` 는 화면이 보낸 분석 결과를 믿지 않습니다. 로그 원문을 받아 서버에서 다시 분석(`analyzeAndValidate`)하고, 근거 줄이 실제 로그에 있는지 확인한 뒤 씁니다. 미리보기(`analyzeLog`)도 같은 함수를 써서 화면과 티켓의 근거가 같습니다.
- 화면에서 받는 값은 요약(255자 자름), 우선순위(`PRIORITY_ORDER` 안의 값만), 대상 이슈 키(같은 프로젝트 키 접두어만), 기록용 판정 정보(`sanitizeGateInput` 으로 형식·길이만 남김)뿐입니다.
- 프로젝트·이슈·사용자 정보는 payload 가 아니라 Forge `context` (`extension.project`, `extension.issue`, `accountId`, `cloudId`) 에서 읽습니다.

## 데이터 흐름

```
[프로젝트 페이지]
  로그 입력 ─ invoke('analyzeLog') ─▶ analysis/ (parse → stages → rules → timeline → validator) ─▶ 분석 결과 + 티켓 초안
           ─ invoke('getDecision') ─▶ flows/runGate (services/teamworkGraph + services/jira(JQL) + services/judge)
                                        ─▶ 추천 결정, 중복 후보, 해결 이력, 담당 팀
  사람이 결정 확인/변경
           ─ invoke('createTicket' | 'addEvidence') ─▶ 재분석·검증 ─▶ Jira 이슈/코멘트 + 이슈 속성 (gate/record)
           (보류는 쓰기 없음, 더 받을 로그 안내만)
[이슈 패널]
  invoke('getIssueAnalysis') ─▶ 이슈 속성 읽기 ─▶ 결과 표시
  invoke('recordOutcome')    ─▶ hdmi-verdict 에 결과 추가 + 코멘트
```

## 저장

커스텀 필드와 Forge 저장소(KVS)는 쓰지 않습니다. Jira 표준 필드 + 이슈 속성만 씁니다. 이슈 속성 값 한도는 32KB 입니다.

| 이슈 속성       | 만드는 곳                                                | 모양                                                                                                                                                                                                                               |
| --------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hdmi-analysis` | `toStoredAnalysis` (handlers.js)                         | `version: 2`: 분석 시각, verdict, 머리줄, 단계, 규칙(근거마다 `verified`), `validation` 요약, `timeline` (최대 120 이벤트, 30KB 안에 들 때까지 줄임), 원본 로그 앞 12,000자(`STORED_LOG_CHARS`) + 잘림 여부. 패널은 v1 도 읽습니다 |
| `hdmi-verdict`  | `src/core/gate/verdict.js`, 쓰기는 `src/flows/record.js` | `{ version: 1, records: [판정], outcomes: [재현 결과] }`, 각 목록 최근 50건(`MAX_ENTRIES`)                                                                                                                                         |

판정 기록 한 건: 시각, 결정, 규칙 추천, 화면 추천, 추천을 따랐는지, 판단 제공자(`none`/`jev`)와 Jev 답, 담당 팀 이름, 걸린 규칙 ID, 결정한 사람 accountId.

## 권한 (scope)

`read:jira-work`, `write:jira-work`, `read:graph:project:jira`, `read:graph:issue:jira`, `read:graph:team:atlassian`, `read:graph:user:atlassian`.

- Teamwork Graph scope 가 빠지면 오류 없이 빈 결과가 오고 JQL 폴백으로 진행합니다.
- scope 나 egress 를 바꾸면 메이저 버전 업그레이드가 되어 설치 사이트에서 재동의가 필요합니다. 배포 명령에 `--approve MAJOR_VERSION_RULE` 을 붙이고 각 사이트에서 `forge install --upgrade` 를 실행합니다.
- Jev 용 egress(`api.typesafe.ai`)는 `manifest.yml` 에 주석으로만 있습니다. 풀면 Runs on Atlassian 자격을 잃습니다.

## 폴더 구조와 레이어

```
src/index.js            Forge function 진입점 (resolvers 의 handler 재노출)
src/resolvers/          invoke 이름 등록(index.js)과 핸들러(handlers.js). Forge context 를 읽는 유일한 레이어
src/core/analysis/      순수: parser, stages, rules, timeline, ticket(초안·ADF), validator, index(analyzeLog, analyzeAndValidate)
src/core/gate/          순수: recommend(추천·Jev 합치기·중복 매칭), history(해결 이력·팀 순위), verdict(판정 기록 모양)
src/flows/              서비스를 불러 한 업무를 끝내는 흐름: runGate(판정 게이트), record(판정 기록 읽기·쓰기)
src/i18n/               문구 카탈로그: messages/en.js, messages/ko.js, catalog.js(순수, 화면과 같이 씀), index.js(서버 요청별 locale, t())
src/services/           외부 호출: jira.js(REST), teamworkGraph.js(GraphQL), judge.js(판단 제공자 연결 지점), jev.js(Jev 클라이언트)
src/demo/               데모 이력: history.json(데이터), seed.js(순수: 이슈 필드·담당자 계획), loader.js(Jira 쓰기)
src/data/samples.js     내장 샘플 로그 5종 (Simulated)
src/frontend/           UI Kit 화면: ProjectPage.jsx, IssuePanel.jsx, 공용 AnalysisView, DecisionGate, DemoHistory, i18n.js(useI18n 훅)
test/                   Jest 단위 테스트. @forge/api 는 test/forgeApiMock.js 로 목, 기본 언어는 test/setupLocale.js (ko)
```

레이어 정의 (의존은 위에서 아래로만):

| 레이어       | 정의                                                                                 | 규칙                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `frontend/`  | 화면. `invoke` 로 리졸버만 부름                                                      | Jira·Forge 서버 API 를 직접 부르지 않음                                                                                                          |
| `resolvers/` | 화면과 서버의 경계                                                                   | Forge `context` 를 읽는 유일한 곳. 읽은 값을 풀어 flows·core 에 넘기고 결과·오류를 화면 형태로 돌려줌                                            |
| `flows/`     | `services/` 를 불러 **한 가지 업무**(판정 게이트 실행, 판정 기록 저장)를 끝내는 흐름 | `context` 를 모르고 값(프로젝트 키, 로그 등)만 받음. 그래서 리졸버와 (앞으로의) Rovo action 이 같이 부를 수 있음. 판단 규칙 자체는 `core/` 에 둠 |
| `services/`  | 외부 시스템 하나당 얇은 클라이언트: Jira REST, Teamwork Graph, Jev                   | 호출·응답 변환만. 업무 판단과 문구를 넣지 않음. `@forge/api` 는 여기서만                                                                         |
| `core/`      | 입력만으로 결과가 정해지는 순수 함수: 분석(`analysis/`)과 판정 규칙(`gate/`)         | `@forge/api`·I/O 금지. 테스트를 가장 많이 둠                                                                                                     |

- `demo/` 는 데모 이력 기능 한 묶음입니다: `history.json`(데이터), `seed.js`(순수), `loader.js`(Jira 쓰기 흐름). 데모 코드를 제출 전에 한 폴더에서 보거나 뺄 수 있습니다. 샘플 로그(`data/samples.js`)는 입력 예시 값이라 따로 둡니다.
- `i18n/catalog.js` 와 `demo/seed.js` 도 `@forge/api` 를 가져오지 않는 순수 함수입니다.
- `i18n/catalog.js` 는 화면 번들에도 들어가므로 Node 전용 모듈을 가져오지 않습니다 (`AsyncLocalStorage` 는 `i18n/index.js` 에만).
- Teamwork Graph 쿼리 이름·필드는 `services/teamworkGraph.js` 에만 둡니다(Preview 라 바뀌면 여기만 고침).

## 중복 매칭

앱이 만드는 요약은 `[HDMI R4] <단계>: <규칙 제목> (<포트>, <모드>)` 형식입니다. 맨 앞의 `[HDMI <규칙 ID>]` 표식은 언어와 무관해서, Teamwork Graph 결과(라벨 없음)에서 이 접두어로 같은 규칙의 티켓을 찾습니다. 표식이 없던 PR #4 까지의 티켓(`[HDMI] <한국어 단계>: <한국어 제목>`)도 `legacyDuplicatePrefix` 로 함께 찾습니다. JQL 폴백과 해결 이력은 `stage-*`·`rule-*` 라벨로 찾습니다.
