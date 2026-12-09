# Devpost 제출 정리 (Codegeist 2026)

Codegeist 2026 Devpost([개요](https://codegeist2026.devpost.com/), [규정](https://codegeist2026.devpost.com/rules))의 공개 페이지를 2026-12-08 에 확인해 정리했습니다. 로그인 없이 읽을 수 있는 내용만 담았고, 제출 양식의 실제 입력란 이름과 순서는 Devpost 에 등록한 뒤 "Enter a Submission" 화면에서 다시 확인해야 합니다. 규정은 주최 측이 바꿀 수 있으므로 제출 전에 규정 페이지를 다시 읽습니다.

## 일정

| 항목           | 일시 (태평양시)                | 한국시간 (KST)                 |
| -------------- | ------------------------------ | ------------------------------ |
| 등록·제출 기간 | 2026-10-27 09:00 ~ 12-22 12:00 | ~ **2026-12-23 05:00**         |
| 심사 기간      | 2027-01-05 13:00 ~ 02-03 17:00 | 2027-01-06 06:00 ~ 02-04 10:00 |
| 수상 발표      | 2027-02-15 09:00 전후          | 2027-02-16 02:00 전후          |

- 마감 전까지 초안을 계속 고칠 수 있습니다. 마감 후에는 침해 자료나 개인정보 삭제처럼 주최 측이 허용한 수정만 됩니다.
- 한 팀이 여러 건을 낼 수 있지만, 각 건이 서로 "substantially different" 해야 합니다.

## 참가 자격과 등록

- 거주 국가의 성년 이상 개인, 그 팀, 또는 설립된 조직. 제외 지역에 브라질, 퀘벡, 러시아, 쿠바, 이란, 북한 등이 있습니다. 한국은 제외 목록에 없습니다.
- 팀·조직은 대표자(Representative) 한 명을 정하고, 상금은 대표자에게 지급됩니다.
- 등록: Devpost 무료 계정으로 "Join Hackathon", 그리고 무료 Atlassian Cloud Developer License 로 Forge 사용.
- 주최 측이나 Devpost 의 재정적·우대 지원을 받아 만든 프로젝트는 실격입니다.

## 필수 요건

- Forge 앱이어야 하고, Jira / Confluence / Jira Service Management / Bitbucket / Teamwork Graph / Rovo 중 하나 이상과 통합해야 합니다.
- Forge manifest 와 Forge 모듈이 하나 이상 있어야 합니다. 기존 프로젝트라면 제출 기간 시작 후에 Forge 로 갱신하거나 다시 만든 것이어야 합니다.
- 카테고리를 하나 고릅니다: Apps for Software Teams, Apps for Business Teams, Apps for Specialized Industries. 주최 측이 재배정할 수 있습니다.
- 심사위원의 테스트 환경에 설치 링크로 설치되어야 하고, 안정적으로 동작하며 영상·설명에 나온 대로 동작해야 합니다.
- 제3자 SDK, API, 데이터는 라이선스 조건을 지킵니다. 오픈소스는 라이선스를 지키고 그 위에 가치를 더하는 경우에 허용됩니다.
- 결과물은 본인이 만든 원본이어야 하고 타인의 권리를 침해하면 안 됩니다.
- Forge LLM 은 선택 사항이며 크레딧은 주어지지 않습니다.

## 제출물 (모두 필수)

1. 프로젝트 자체 (Forge 앱).
2. 데모 영상: 5분 미만, YouTube 공개, 앱이 만들어진 기기에서 실제로 도는 모습. 제3자 상표와 저작권 음악은 허락 없이 쓰지 않습니다. 심사위원은 5분 이후를 보지 않아도 됩니다.
3. 심사위원용 설치 링크 (Atlassian 의 "start sharing your app" 안내에 따라 만듭니다).
4. 설정 방법을 자세히 적은 테스트 안내 (필요한 설정과 통합 모두).
5. 기능 설명 텍스트.
6. 주요 기술 요건(Forge + Atlassian 통합)을 어떻게 충족하는지에 대한 설명.
7. 카테고리 선택과, 신청하는 보너스상별 설명.
8. 모든 자료는 영어. 영어가 아닌 자료는 영어 번역을 함께 냅니다.

## 상

- 대상(카테고리별 1~3위): 1위 $15,000 + Team 2027 (AMER) 티켓 2장(여행 경비 제외) + Atlassian 블로그 소개 + 굿즈, 2위 $8,000, 3위 $5,000.
- 보너스상 (각 $1,500, 상별 6팀):
  - Best Agents: `rovo:agent`, `rovo:agentConnector`, 재사용 가능한 `rovo:skill`, `rovo:action`.
  - Best app with Atlassian MCP: `rovo:mcp` 로 도구를 노출한 앱.
  - Best apps with Teamwork Graph integration: Teamwork Graph API 를 읽거나 쓰는 앱.
  - Best Marketplace published app: Marketplace 에 게시했거나 심사를 요청한 앱. 리스팅 링크나 심사 티켓 링크가 필요합니다.
- 참가상: 처음 300 제출자에게 Developer Swag Pack (제출당 최대 4명, 1인 1회).
- 한 제출물이 대상 하나와 보너스상 하나까지 받을 수 있습니다.
- 수상자는 신원 확인과 서약서를 내야 하고, 세금과 수수료는 본인 부담입니다 (W-9 또는 W-8BEN 필요할 수 있음).

## 심사 기준

1차는 통과·탈락입니다: 주제에 맞는지, 필수 API·SDK 를 실제로 쓰는지.

2차는 아래 다섯 항목을 각 20% 로 봅니다. 동점이면 아래 순서대로 점수를 비교하고, 그래도 같으면 심사위원 투표입니다.

| 항목                         | 규정이 보는 것                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------ |
| Technological Implementation | 껍데기가 아닌, 실제로 동작하는 의미 있는 앱 (하드코딩된 데모 경로는 감점 요인) |
| Design                       | 완성도 있고 일관된 제품 경험                                                   |
| Potential Impact             | 실제 문제를 풀 수 있다는 설득력                                                |
| Innovation / Idea            | 창의성과 새로움                                                                |
| Presentation                 | 영상이 처음부터 끝까지 보여 주는지, 설명이 명확한지                            |

## 권리 관련

- 주최 측에 심사용 비독점 사용권을 줍니다.
- 주최 측과 Devpost 는 대회 후 3년간 참가자 이름과 모습을 홍보에 쓸 수 있습니다.
- 분쟁은 AAA 중재로 해결하고 뉴욕주법이 적용됩니다.

## 이 프로젝트 제출 체크리스트

상태는 2026-12-08 기준 추정이며, 코드와 맞지 않으면 고칩니다.

| 항목            | 이 프로젝트의 답 / 할 일                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 카테고리        | 후보: Apps for Specialized Industries (제조·하드웨어). 확정 필요.                                                                                             |
| 필수 통합       | Jira (`jira:projectPage`, `jira:issuePanel`) + Teamwork Graph + Rovo.                                                                                         |
| 보너스상 후보   | Best Agents (`rovo:agent`), Best app with Atlassian MCP (`rovo:mcp`), Best apps with Teamwork Graph. Marketplace 는 게시·심사 요청 여부를 정해야 함.          |
| 보너스상 설명   | 신청하는 상마다 별도 설명 작성 (규칙 기반 판정, 읽기 전용 MCP 도구, 판정 게이트의 Teamwork Graph 조회).                                                       |
| 설치 링크       | `forge install` 이 아닌 공유용 링크를 만들어 심사위원 사이트에서 설치되는지 확인. 개발 환경 데모 사이트 `one-atlas-kjct.atlassian.net` 는 2027-03-05 에 만료. |
| 테스트 안내     | 루트 README 의 "Judge Quick-Test Path" 를 영어로 다듬어 Devpost 에 붙임. 외부 설정 없이 쓰는 경로를 먼저.                                                     |
| 영상            | 5분 미만, YouTube 공개, 영어 자막 또는 영어 설명. 데모 시나리오: 원클릭 데모, 판정 게이트, 이슈 패널, Rovo 채팅. 상표·저작권 음악 금지.                       |
| 영어 설명       | 기능, Forge 와 Atlassian 통합 충족 방식, 데이터 출처(합성 로그 여부)와 한계 명시.                                                                             |
| 서드파티 데이터 | 합성 데이터임을 밝히고, 실데이터를 쓰면 출처와 라이선스 확인.                                                                                                 |
| 심사 대비       | 하드코딩된 데모 경로가 아니라 입력 로그를 실제로 분석한다는 점을 영상에서 보여 줌.                                                                            |
| 주의            | `rovo:mcp` 앱은 2027-01-05 부터 `app.rovo` 메타데이터가 필수인데 현재 CLI 스키마가 받지 않음 (`manifest.yml` 주석 참고). 제출 전 CLI 지원 여부 확인.          |
| 제출            | 12-22 12:00 PST (12-23 05:00 KST) 보다 하루 이상 일찍 제출하고, 제출 후 설치 링크와 영상 공개 상태를 다시 확인.                                               |

## 제출 양식 입력값

2026-12-09 에 Devpost 의 내 제출 초안(Draft)에서 직접 읽은 입력란입니다. 팀 추가 단계는 건너뜁니다(혼자 제출). 화면에 입력하는 값은 영어입니다. 아래 "제안값"은 초안이며, "직접 채움"은 사람이 정해야 하는 값입니다. 양식에는 아무것도 입력하거나 저장하지 않았습니다.

### 1. Project overview

| 입력란                | 제한                       | 제안값                                                                                                                                                                      |
| --------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project name (필수)   | 60자                       | `HDMI Log Analyzer`                                                                                                                                                         |
| Elevator pitch (필수) | 200자                      | `Turns raw HDMI handshake logs and EDID bytes into evidence-backed Jira tickets, with a Teamwork Graph decision gate that finds duplicates, past fixes and the right team.` |
| Thumbnail             | JPG/PNG/GIF, 5MB, 3:2 권장 | 직접 준비 (프로젝트 페이지 화면 캡처 등)                                                                                                                                    |

### 2. Project details

| 입력란                             | 제안값                                                                                                                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| About the project (필수, Markdown) | 영감, 배운 점, 만든 방법, 어려웠던 점 순으로 작성. 루트 `README.md` 의 소개와 규칙 기반 판정(LLM 없음), 판정 게이트, Rovo 에이전트, 읽기 전용 MCP 를 근거로 쓴다. 합성 로그임을 명시한다. |
| Built with (필수, 태그 25개까지)   | `forge`, `atlassian-forge`, `jira`, `teamwork-graph`, `rovo`, `mcp`, `ui-kit`, `react`, `javascript`, `nodejs`                                                                            |
| "Try it out" links                 | 설치 링크, GitHub 저장소 `https://github.com/rach-rgb/codegeist-forge-demo`                                                                                                               |
| Image gallery                      | 최대 15장, 3:2 권장. 프로젝트 페이지, 판정 게이트, 이슈 패널, Rovo 채팅 화면 캡처. 직접 준비                                                                                              |
| Demo video URL (필수)              | YouTube 공개 영상만 허용 (비공개·일부 공개·비밀번호 영상 불가), 첫 5분만 심사. 직접 채움                                                                                                  |

### 3. Additional info

심사위원과 주최 측에만 보이는 값입니다.

| 입력란                                       | 제안값                                                                                                                                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Submitter Type (필수)                        | `Individual` (팀 단계를 건너뛰는 경우)                                                                                                                                                                                                                        |
| Submitter Country of Residence (필수)        | 직접 선택 (목록에 `Korea Republic of` 있음)                                                                                                                                                                                                                   |
| Canada 거주 시 주 (필수)                     | `N/A`                                                                                                                                                                                                                                                         |
| Organization Name (필수)                     | `N/A` (조직 대표가 아니라면)                                                                                                                                                                                                                                  |
| 프로젝트 시작일 (필수)                       | `2026-12-02` (저장소 첫 커밋 기준, 직접 확인)                                                                                                                                                                                                                 |
| 새 프로젝트인지 (필수)                       | `New` (제출 기간 시작 2026-10-27 이후에 만듦). `Existing` 일 때만 설명란을 쓴다.                                                                                                                                                                              |
| 설치 링크 URL (필수)                         | 직접 채움. Developer Console 의 Distribution 에서 설치 링크 공유를 켜고 발급된 URL 을 복사한다.                                                                                                                                                               |
| Testing instructions                         | 루트 README 의 "Judge Quick-Test Path" 3단계를 옮긴다: 프로젝트 사이드바의 HDMI Log Analyzer 열기, Load demo history, 샘플 선택 후 Analyze 하고 판정 게이트를 따라 티켓 만들기, 생성된 이슈에서 HDMI Analysis 열기. Rovo 에이전트와 MCP 확인 방법도 덧붙인다. |
| App ID (필수)                                | `a7da947d-0c96-4173-b7c0-4933aa01db30` (`manifest.yml` 의 `app.id` 끝부분. Developer Console 값과 대조)                                                                                                                                                       |
| 주요 기술 요건 충족 설명 (필수)              | 사용한 제품과 역할을 이름으로 적는다: Forge(UI Kit, 리졸버, Runs on Atlassian), Jira(프로젝트 페이지, 이슈 패널, 이슈 속성, 이슈 링크), Teamwork Graph(판정 게이트의 중복·담당 팀 조회), Rovo(에이전트, 액션), `rovo:mcp`(읽기 전용 도구).                    |
| Category (필수)                              | 후보 `Apps for Specialized Industries`. 직접 확정.                                                                                                                                                                                                            |
| 카테고리를 고른 이유 (필수)                  | 제조·디스플레이 하드웨어 엔지니어가 쓰는 도메인 지식(HDMI 프로토콜과 EDID)을 Jira 작업 흐름에 넣은 앱이라는 점을 적는다.                                                                                                                                      |
| Bonus Prize                                  | 선택 목록은 Best Agents, Best apps with Teamwork Graph integration, Best Marketplace published app, Best app with Atlassian MCP 네 가지이며 하나만 고를 수 있어 보인다. 어느 상을 낼지 직접 확정. 규정의 "보너스별 설명"은 설명란에 함께 쓴다.                |
| Marketplace 상 URL                           | Marketplace 상을 고를 때만. 리스팅 또는 심사 티켓 링크.                                                                                                                                                                                                       |
| Forge 사용 경험 (필수)                       | 잘 된 점, 어려웠던 점, 개선할 점. 직접 작성 (예: `rovo:mcp` 의 `app.rovo` 메타데이터를 현재 CLI 스키마가 받지 않는 점).                                                                                                                                       |
| 사용한 AI 도구 (필수)                        | 직접 채움 (예: Claude Code).                                                                                                                                                                                                                                  |
| 대회로 새 기술을 얼마나 익혔는지 (필수)      | `Not at all` ~ `Significantly` 중 선택, 직접.                                                                                                                                                                                                                 |
| Forge/Atlassian 제품을 다시 쓸 가능성 (필수) | `Very unlikely` ~ `Very likely` 중 선택, 직접.                                                                                                                                                                                                                |
| 확인 체크 3개 (필수)                         | 성년, 참가 가능 지역 거주, 주최 측 소속 아님. 본인이 직접 확인하고 체크한다.                                                                                                                                                                                  |

### 4. Submit

마지막 단계(Submit)는 위 단계가 모두 채워진 뒤 열립니다. 제출 후 마감까지는 초안처럼 고칠 수 있습니다.

## 붙여넣을 문구

위 표의 항목 가운데 사람이 정하지 않아도 되는 것을 실제 문구로 적었습니다. 코드와 README 에 있는 내용만 썼고, 설치 링크와 영상이 정해지면 `[...]` 자리를 바꿉니다. 아래는 Devpost 에 그대로 입력하는 영어 문구입니다.

### Project name

```
HDMI Log Analyzer
```

### Elevator pitch (174자)

```
Turns raw HDMI handshake logs and EDID bytes into evidence-backed Jira tickets, with a Teamwork Graph decision gate that finds duplicates, past fixes and the right team.
```

### About the project

```markdown
## Inspiration

When a display stays black, the support ticket usually says "no signal" and carries a screenshot. Engineers then ask for logs, cables and firmware versions over several rounds, and the same failure gets filed again as a new ticket because nobody can see that it was solved last month.

## What it does

HDMI Log Analyzer is a Jira app for display and hardware engineers. Paste an HDMI connection log (and optionally the EDID bytes) and the app:

- walks the connection through its stages (hot plug, EDID, link training, HDCP, video) and applies deterministic rules, for example an HPD storm, an EDID read failure, or an FRL training failure that falls back to TMDS;
- decodes real EDID bytes (model name, TMDS clock, HDR, VRR, DSC, max FRL rate) and checks which video modes fit the link;
- shows where the evidence ends, such as PC or GPU side behaviour the log cannot verify, instead of guessing a cause;
- blocks unverified claims: every statement must cite a real log line, and phrases that overclaim ("proves that", "100% confirmed") are rejected;
- opens a **decision gate** before anything is written to Jira. It uses Atlassian Teamwork Graph, with a JQL fallback, to show open duplicates, past tickets in the same stage with their verified fix, known causes confirmed on earlier tickets, and the team that usually fixes this kind of failure. The engineer then chooses to create a new ticket, add evidence to an existing one, or stop;
- writes the result as a ticket with an evidence comment and a short lab reproduction recipe, and shows the full analysis in an issue panel.

A Rovo agent offers the same flow in chat, and a read-only MCP server exposes the analysis and context lookup to external AI clients. Writing to Jira is only possible from the Rovo agent (after the user agrees) and from the project page.

## How we built it

Forge app (Node.js 22, UI Kit) with a project page, an issue panel, a Rovo agent with three actions, and a `rovo:mcp` module. The analysis is pure JavaScript with no external calls, so the app declares no egress. State lives in Jira issue properties and issue links. The decision gate calls the Teamwork Graph API as the user and falls back to JQL when it is unavailable.

## Challenges

- Keeping the verdict deterministic: the language model never decides, it only explains the rule result and the guardrails.
- Teamwork Graph is in preview, so every query degrades gracefully instead of failing.
- Deciding what the log cannot prove, and saying so.

## What we learned

A decision gate that shows past fixes before a ticket is created changes the behaviour more than a better ticket template does. Evidence discipline (cited lines, no overclaims) is what makes engineers trust an automated first pass.

## Notes for judges

All sample logs and demo tickets are simulated. The app creates demo history with one click so the decision gate can be tried on an empty project.
```

### Built with

```
forge, atlassian-forge, jira, teamwork-graph, rovo, mcp, ui-kit, react, javascript, nodejs
```

### Try it out links

```
Install: [설치 링크]
Source: https://github.com/rach-rgb/codegeist-forge-demo
```

### Testing instructions

```
Requirements: a Jira Software project where you can create issues. No external accounts, API keys or configuration are needed.

1. Open the project and click "HDMI Log Analyzer" in the sidebar.
2. Click "Load demo history" and confirm. This creates simulated past tickets and known-cause tickets so the decision gate has something to find. It only touches tickets the app created before.
3. Choose a built-in sample (or "Random log") and click Analyze. Follow the decision gate and create a ticket, or add evidence to a suggested ticket.
4. Open the created issue and click "HDMI Analysis" in the app menu next to the issue title to see the issue panel.
5. Optional, needs Rovo: open the "HDMI Evidence Agent" in Rovo chat and try "Analyze the built-in sample frl-fallback".
6. Optional: connect an MCP client to the app's MCP server. It lists two read-only tools, analyze-hdmi-log and find-related-context. No write tool is exposed.

Without Rovo, steps 1 to 4 still work in full. Teamwork Graph results fall back to Jira search when the graph returns nothing.
```

### How the project meets the main technology requirement

```
The app is built on Atlassian Forge (Node.js 22, UI Kit, Runs on Atlassian, no egress) and integrates with four Atlassian capabilities:

- Jira: a project page (jira:projectPage) for analysis and the decision gate, and an issue panel (jira:issuePanel) for the stored analysis. Tickets, comments, issue links and issue properties are written through the Jira REST API.
- Teamwork Graph: the decision gate reads the graph (projects, issues, teams, users) to find duplicates, past resolutions and the owner team.
- Rovo: a rovo:agent with three actions that runs the same analysis and gate in chat.
- Atlassian MCP: a rovo:mcp module that exposes only the two read-only tools to external AI clients.
```

### Why this category

```
Apps for Specialized Industries: the app encodes domain knowledge from display and consumer-electronics hardware work (HDMI link training, EDID, HDCP) in a Jira workflow, so hardware support engineers get the context they need before filing or triaging a ticket.
```

### Forge 사용 경험 (초안, 직접 고쳐 쓴다)

```
What worked well: UI Kit with a resolver was enough to build a project page and an issue panel quickly, and Runs on Atlassian let us ship with no egress. The Rovo agent, action and MCP modules reuse the same functions, so the chat and external clients see the same behaviour.

What was hard: Teamwork Graph is in preview, so field names and project identifiers needed trial and error on a real site, and we had to add a JQL fallback. The rovo:mcp metadata (app.rovo) required from 2027-01-05 is not accepted by the current CLI schema yet. A new issue also needs one click on the app menu before the issue panel opens.

What we would improve: clearer Teamwork Graph schema documentation and a local way to test Rovo actions.
```

### Which AI tools

```
Claude Code (Anthropic Claude) for code, tests and documentation, and Rovo for the in-product agent.
```

### 직접 정해야 하는 값

- 설치 링크, 영상 URL, 썸네일과 이미지.
- 거주 국가, 카테고리와 보너스상 최종 선택, 시작일 확인.
- 대회로 익힌 정도와 재사용 의향(선택 목록), 확인 체크 3개.
- Forge 사용 경험은 위 초안이 실제 경험과 맞는지 확인하고 고친다.
