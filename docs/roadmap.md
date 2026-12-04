# 진행 중인 작업과 남은 일

## 진행 중: 리팩터링 PR (2026-12-04 시작, 판정 게이트 분리·i18n·타임라인)

다른 스레드에서 아래 세 가지를 한 PR 에 커밋을 나눠 진행 중입니다. 병합 전까지 다른 문서는 `main` 기준이고, 병합되면 이 절과 해당 문서를 갱신합니다.

1. **판정 게이트를 리졸버에서 분리**: `src/gate/runGate.js` 의 `runGate({ text, projectKey, projectId, cloudId })` 를 리졸버와 (앞으로의) Rovo action 이 같이 씁니다. `createTicket`·`addEvidence` 에서 반복되는 "재분석 → 기록 → 속성 저장" 은 `recordDecision()` 으로, 프로젝트 확인은 헬퍼 하나로 합칩니다.
2. **문구 카탈로그(영어화 준비)**: `src/i18n/{en,ko}.js`. 서버는 문장 대신 코드와 값(예: `{ code: 'duplicate-exists', key: 'NQ2026-9' }`)을 돌려주고 화면이 번역합니다. `STATUS_VIEW`·`STATUS_TEXT`·`DECISION_TEXT` 같은 중복 표를 하나로 합칩니다. 중복 매칭은 요약의 바뀌지 않는 규칙 ID(예: `[HDMI R3]`)로 바꾸며, 이 때문에 **데모 이력을 다시 만들어야** 합니다.
3. **타임라인과 검증 결과**: `analyzeLog` 가 `timeline` 을 돌려주고, Validator 를 모든 경로에서 돌려 근거마다 `verified` 와 `validation` 요약을 남깁니다. `hdmi-analysis` 저장 형식을 `version: 2` 로 올리고 v1 도 읽습니다. 이슈 속성 32KB 한도 때문에 타임라인 길이에 상한을 둡니다.

## 남은 리팩터링 후보 (미착수)

- 로그 입력 경로 추상화: `resolveLogText(payload)` 로 `{ text }` 와 `{ issueKey, attachmentId }` 를 같이 받기(첨부 로그 분석 준비). 크기 한도 상수 한곳으로.
- 화면: invoke + 로딩·오류 패턴을 `useInvoke` 훅으로, `page.jsx` 상태를 단계별 컴포넌트로.
- ADF 헬퍼 중복(`ticket.js`, `seed.js`) → 공용 파일. 데모 전용 Jira 함수(전환·링크)는 `src/demo/` 로.
- TWG 호출 수 줄이기 또는 캐시.

## 보류 중인 기능

- Jev 연결: egress·재동의·Runs on Atlassian 자격 문제로 보류 ([decision-gate.md](decision-gate.md#판단-제공자-jev-servicesjudgejs-servicesjevjs)).
- Rovo agent·Confluence 읽기: PR #1 에서 붙였다가 PR #2 에서 뺐습니다. 다시 넣을 때는 사용자 확인 후.

## 제출 전 할 일

- 화면·티켓 문구 영어화 (리팩터링 PR 의 카탈로그 위에서)
- production 배포와 설치 링크
- 5분 미만 데모 영상, 영어 설명
