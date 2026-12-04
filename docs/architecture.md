# 아키텍처

## 한 줄 요약

HDMI 연결 로그를 붙여넣으면 규칙으로 어느 단계(HPD → EDID → 링크 → HDCP → VIDEO)에서 깨졌는지 판정하고, **판정 게이트**에서 팀 맥락(Teamwork Graph, 해결 이력)을 보여 준 뒤 사람이 고른 결정(새 티켓 / 기존 티켓에 근거 추가 / 보류)대로 Jira 에 씁니다. 분석은 LLM 없이 순수 함수로 돌아가고, 기본 배포에는 외부 호출(egress)이 없습니다.

## 스택

- Atlassian Forge, 런타임 `nodejs22.x`
- UI Kit (`@forge/react`, `render: native`) + `@forge/bridge` 의 `invoke`
- 백엔드: `@forge/resolver` 함수 하나(`resolver`, 진입점 `src/index.js` → `src/resolvers/index.js`)
- 외부 API: Jira REST v3, Teamwork Graph(GraphQL, Preview). 모두 `api.asUser()` (사용자 권한)
- 선택: Jev (TypeSafe AI 판단 전용 모델). 기본 꺼짐, egress 선언 없음
- 도구: ESLint 9 (flat config, `eslint-plugin-react` 가 10 을 지원하지 않아 9 고정), Jest 30 + babel-jest (babel 설정은 `package.json` 안에 인라인. 루트 babel 설정 파일은 Forge 번들링에 영향을 줄 수 있어 두지 않음)
- CI: GitHub Actions `npm ci → npm run lint → npm test` (Node 22)

## Forge 모듈 (`manifest.yml`)

| 모듈 | key | 화면 | 하는 일 |
| --- | --- | --- | --- |
| `jira:projectPage` | `hdmi-log-analyzer-page` | `src/frontend/page.jsx` | 데모 이력 불러오기, 로그 입력(샘플 5종) → 분석 → 판정 게이트 → 새 티켓 / 근거 추가 / 보류 |
| `jira:issuePanel` | `hdmi-analysis-panel` | `src/frontend/index.jsx` | 저장된 분석 결과, 원본 로그, 판정 기록, 재현 결과(Verdict) 버튼 |

새 이슈에서는 이슈 패널이 자동으로 열리지 않습니다. 이슈 제목 옆 앱 메뉴에서 **HDMI Analysis** 를 한 번 눌러야 합니다.

## 리졸버 (`src/resolvers/handlers.js`)

| 이름 | 호출 화면 | 쓰기 | 설명 |
| --- | --- | --- | --- |
| `getSamples` | 페이지 | 없음 | 내장 샘플 로그 (`src/samples/`) |
| `analyzeLog` | 페이지 | 없음 | 분석 결과 + 티켓 초안 + 우선순위 목록 |
| `getDecision` | 페이지 | 없음 | 판정 게이트: 규칙 추천 + TWG/JQL 맥락 + 해결 이력 + (선택) Jev |
| `createTicket` | 페이지 | 이슈 생성, 속성 2개 | 서버에서 재분석·Validator 후 이슈 생성, `hdmi-analysis`·`hdmi-verdict` 저장 |
| `addEvidence` | 페이지 | 코멘트, `hdmi-verdict` | 같은 프로젝트 이슈에만. 근거 코멘트 + 재현 횟수 +1 |
| `getIssueAnalysis` | 패널 | 없음 | 이슈 속성 두 개를 읽음 |
| `recordOutcome` | 패널 | `hdmi-verdict`, 코멘트 | Confirmed / Rejected / Needs more data |
| `loadDemoHistory` | 페이지 | 이슈·코멘트·전환·링크 | 데모용 가상 과거 티켓 11건 생성 (`src/demo/`, 이미 있는 항목은 건너뜀) |

리졸버는 성공 시 결과 객체, 실패 시 `{ error: '<사람이 읽을 문장>' }` 을 돌려줍니다(예외를 던지지 않음). 부분 실패는 `warnings: string[]` 로 함께 돌려줍니다. 서비스 함수(`src/services/*`)도 같은 `{ error }` 모양을 씁니다.

### 신뢰 경계

- `createTicket`·`addEvidence` 는 화면이 보낸 분석 결과를 믿지 않습니다. 로그 원문을 받아 서버에서 다시 분석하고, Validator 로 근거 줄이 실제 로그에 있는지 확인한 뒤 씁니다.
- 화면에서 받는 값은 요약(255자 자름), 우선순위(`PRIORITY_ORDER` 안의 값만), 대상 이슈 키(같은 프로젝트 키 접두어만), 기록용 판정 정보(`sanitizeGateInput` 으로 형식·길이만 남김)뿐입니다.
- 프로젝트·이슈·사용자 정보는 payload 가 아니라 Forge `context` (`extension.project`, `extension.issue`, `accountId`, `cloudId`) 에서 읽습니다.

## 데이터 흐름

```
[프로젝트 페이지]
  로그 입력 ─ invoke('analyzeLog') ─▶ analysis/ (parse → stages → rules) ─▶ 분석 결과 + 티켓 초안
           ─ invoke('getDecision') ─▶ gate/ + services/teamworkGraph + services/jira(JQL) + services/judge
                                        ─▶ 추천 결정, 중복 후보, 해결 이력, 담당 팀
  사람이 결정 확인/변경
           ─ invoke('createTicket' | 'addEvidence') ─▶ 재분석 + Validator ─▶ Jira 이슈/코멘트 + 이슈 속성
           (보류는 쓰기 없음, 더 받을 로그 안내만)
[이슈 패널]
  invoke('getIssueAnalysis') ─▶ 이슈 속성 읽기 ─▶ 결과 표시
  invoke('recordOutcome')    ─▶ hdmi-verdict 에 결과 추가 + 코멘트
```

## 저장

커스텀 필드와 Forge 저장소(KVS)는 쓰지 않습니다. Jira 표준 필드 + 이슈 속성만 씁니다. 이슈 속성 값 한도는 32KB 입니다.

| 이슈 속성 | 만드는 곳 | 모양 |
| --- | --- | --- |
| `hdmi-analysis` | `toStoredAnalysis` (handlers.js) | `version: 1`, 분석 시각, verdict, 머리줄, 단계, 규칙(근거 포함), 원본 로그 앞 12,000자(`STORED_LOG_CHARS`) + 잘림 여부 |
| `hdmi-verdict` | `src/gate/verdict.js` | `{ version: 1, records: [판정], outcomes: [재현 결과] }`, 각 목록 최근 50건(`MAX_ENTRIES`) |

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
src/analysis/           순수 함수: parser, stages, rules, ticket(초안·ADF), validator, index(analyzeLog)
src/gate/               순수 함수: recommend(추천·Jev 합치기·중복 매칭), history(해결 이력·팀 순위), verdict(판정 기록)
src/services/           외부 호출: jira.js(REST), teamworkGraph.js(GraphQL), judge.js(판단 제공자 연결 지점), jev.js(Jev 클라이언트)
src/demo/               데모 이력: history.json(데이터), seed.js(순수: 이슈 필드·담당자 계획), loader.js(Jira 쓰기)
src/samples/            내장 샘플 로그 5종 (Simulated)
src/frontend/           UI Kit 화면: page.jsx, index.jsx(패널), AnalysisView, DecisionGate, DemoHistory
test/                   Jest 단위 테스트. @forge/api 는 test/forgeApiMock.js 로 목
```

- `analysis/`·`gate/`·`demo/seed.js` 는 `@forge/api` 를 가져오지 않는 순수 함수입니다. 테스트는 여기에 가장 많이 둡니다.
- `@forge/api` 를 가져오는 곳은 `services/` 와 `demo/loader.js` 뿐입니다.
- Teamwork Graph 쿼리 이름·필드는 `services/teamworkGraph.js` 에만 둡니다(Preview 라 바뀌면 여기만 고침).

진행 중인 리팩터링 PR이 이 구조를 바꿉니다: 판정 게이트를 `src/gate/runGate.js` 로 분리, 화면 문구를 `src/i18n/{en,ko}.js` 카탈로그로 분리, `hdmi-analysis` 저장 형식 v2(타임라인·근거 검증 결과). 병합되면 이 문서를 갱신합니다.
