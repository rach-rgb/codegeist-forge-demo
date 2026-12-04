# 판정 게이트

분석 뒤, Jira 에 쓰기 전에 한 번 거치는 단계입니다. `getDecision` 은 읽기만 하고, 사람이 추천을 확인하거나 바꾼 뒤 버튼을 눌러야 `createTicket` / `addEvidence` 가 씁니다. 보류는 쓰기가 없습니다.

코드: 리졸버 `getDecision` (`src/resolvers/handlers.js`), 순수 로직 `src/gate/`, 외부 호출 `src/services/{teamworkGraph,jira,judge,jev}.js`, 화면 `src/frontend/DecisionGate.jsx`.

## 결정 값 (`DECISIONS`, `gate/recommend.js`)

`new` 새 티켓 발행 · `add` 기존 티켓에 근거 추가 · `hold` 보류 (추가 로그 요청) · `normal` 정상 (티켓 불필요).

## 흐름

1. 서버에서 로그를 분석합니다. `normal` 이면 외부 호출 없이 바로 `normal` 을 돌려줍니다.
2. 병렬로 **팀 맥락**(Teamwork Graph)과 **해결 이력**(JQL)을 가져옵니다.
3. **중복 후보**를 찾습니다 (TWG → 비거나 실패하면 JQL 폴백).
4. 해결 이력으로 팀 순위를 매깁니다 (`teams[0]` 이 담당 팀 추천).
5. **규칙 추천**을 만들고, **판단 제공자**(기본 없음, 선택 Jev)의 답을 합칩니다.
6. 화면은 추천을 기본값으로 보여 주고, 사람이 고른 결정과 판정 정보(기록용)를 쓰기 리졸버에 넘깁니다.

## 팀 맥락: Teamwork Graph (`services/teamworkGraph.js`)

Preview API 입니다. 새 앱은 raw cypherQuery 를 쓸 수 없어 큐레이티드 쿼리만 쓰고, 모든 필드는 `first ≤ 25`, 항상 `asUser` 로 부릅니다.

| 쿼리 | 쓰임 |
| --- | --- |
| `jiraSpaceWorkItems(spaceAri)` | 프로젝트 최근 작업 항목 25건 → 중복 후보 |
| `atlassianTeamsBySpace(spaceAri)` | 프로젝트에 "기여하는 팀"으로 연결된 팀 (최대 3개 `MAX_TEAMS`) |
| `atlassianTeamMembers(teamAri)` | 팀별 팀원 (최대 5명 `MAX_MEMBERS`) |
| `atlassianUserAssignedJiraWorkItems(userAri)` | 팀원별 HDMI 담당 수 |

- ARI: 프로젝트 `ari:cloud:jira:<cloudId>:project/<projectId>`, 사용자 `ari:cloud:identity::user/<accountId>`.
- `JiraWorkItem` 에는 라벨이 없어 요약 접두어로 중복을 찾습니다(`duplicatePrefix`, `matchDuplicates`). 앱이 만들 요약과 똑같은 항목을 앞에 두고, 완료 상태(`done|closed|resolved|완료|닫힘|해결`)는 뺍니다.
- scope 가 빠지면 오류 없이 빈 결과입니다. 팀이 0개면 사이트에서 프로젝트에 팀을 연결하지 않은 것입니다(화면에 연결 안내).
- Rovo action 안에서 TWG 를 부르면 "User is not permitted" 오류 보고가 있어 프로젝트 페이지 리졸버에서만 부릅니다.
- 팀원 수만큼 그래프 호출이 붙어(최대 15번) 게이트를 열 때 지연이 생깁니다. 알려진 개선 후보입니다.

### JQL 폴백 (`searchOpenIssuesByLabels`)

TWG 가 실패하거나 결과가 비면 같은 `stage-<단계>`·`rule-<id>` 라벨의 열린 이슈를 JQL 로 찾습니다. 화면에는 어느 경로(`twg`/`jql`)로 찾았는지와 이유가 표시됩니다.

## 해결 이력 (`gate/history.js`, `searchResolvedIssuesByLabels`)

- 1순위 규칙 단계의 `stage-` 라벨로 완료된 이슈를 최근 해결 순으로 10건까지 찾습니다.
- 같은 규칙 라벨을 앞에 두고(안정 정렬), 앞 5건(`HISTORY_SHOWN`)을 보여 주며 그중 3건(`HISTORY_WITH_NOTES`)은 마지막 코멘트(조치)를 240자로 줄여 붙입니다.
- 담당자를 해결자로 보고 건수를 셉니다. 팀원 해결 건수 합이 많은 팀이 앞으로 오고(같으면 TWG 순서), 이 팀이 담당 팀으로 추천됩니다.
- 실패해도 게이트는 계속합니다.

## 규칙 추천 (`ruleRecommendation`)

| 조건 | 추천 |
| --- | --- |
| verdict `normal` | `normal` |
| 걸린 규칙 없음 (VIDEO ON 도 없음) | `hold` |
| 1순위 규칙 근거가 3줄 미만 (`MIN_EVIDENCE_LINES`) | `hold` |
| 중복 후보 있음 | `add` (첫 후보가 대상) |
| 그 외 | `new` |

보류일 때는 `holdHints` 가 더 받을 로그를 안내합니다(로그에 없는 단계, symptom 없음, MODE_REQUEST 없음, 인식 못 한 줄).

## 판단 제공자: Jev (`services/judge.js`, `services/jev.js`)

Jev 는 TypeSafe AI 의 판단 전용 모델입니다. 기본은 꺼져 있습니다.

- Forge 변수 `TYPESAFE_API_KEY` 가 없으면 provider `none`: Jev 단계를 건너뛰고 화면에 Jev 칸도 없습니다.
- 켜려면 `manifest.yml` 의 `external.fetch.backend` 주석(`api.typesafe.ai`)을 풀고 `forge variables set --encrypt TYPESAFE_API_KEY <키>` 를 실행합니다. 선택 변수: `JEV_MODEL` (기본 `jev-latest`), `JEV_THRESHOLD` (기본 0.8), `JEV_TIMEOUT_MS` (기본 3000).
- egress 추가는 메이저 버전 업그레이드(재동의)이고 Runs on Atlassian 자격을 잃습니다. 그래서 보류 중입니다.
- Jev 에는 원본 로그 대신 분석 요약(단계, 규칙, 근거 줄, 후보 티켓 키·요약, 팀 이름)만 보냅니다. 사람 이름·accountId 는 보내지 않습니다.
- 질문: `decision`, `duplicate_of`, `evidence_sufficient`, `severity`, `owner_team`. 응답 모양은 공개 문서에 예시가 없어 여러 모양을 받아들이도록 읽습니다(`readChoice`, `readScore`, `readNoul`).
- 오류·시간 초과면 그 판정만 규칙 기준으로 진행합니다.

### 합치기 (`mergeJudgement`)

확신도가 기준 이상이고 값이 유효한 답만 규칙 값을 덮어쓰고(`source.<필드> = 'jev'`), 나머지는 `lowConfidence` 에 남겨 "사람 판단 필요"로 표시합니다. `add` 인데 대상이 없으면 규칙 기준 대상, 그것도 없으면 `new` 로 되돌립니다. `evidence_sufficient = false` 를 확신하면 `nullHypothesis` 표시를 붙입니다.

## 판정 기록 (`gate/verdict.js`)

`createTicket` / `addEvidence` 가 이슈 속성 `hdmi-verdict` 에 기록을 덧붙입니다. 화면이 보낸 판정 정보는 `sanitizeGateInput` 으로 형식·길이만 남기고, 규칙 추천은 서버가 다시 계산한 값을 씁니다. 재현 횟수는 `new`·`add` 기록 수입니다. 이슈 패널의 Confirmed / Rejected / Needs more data 는 `outcomes` 에 들어가고 코멘트도 남깁니다.
