# Devpost 제출 값 (Codegeist 2026)

Devpost 제출 양식에 입력해야 하는 값만 정리했습니다. 양식의 입력란은 2026-12-09 에 내 제출 초안(Draft)에서 직접 읽었고, 팀 추가 단계는 건너뜁니다(혼자 제출). 규정은 주최 측이 바꿀 수 있으므로 제출 전에 양식을 다시 확인합니다.

## 제출 요건 요약

- Forge 앱이어야 하고 Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph, Rovo 중 하나 이상과 통합합니다.
- 필수 자료는 설치 링크, 테스트 안내, YouTube 공개 데모 영상(5분 미만), 기능 설명, 기술 요건 충족 설명, 카테고리와 보너스상 선택입니다.
- 모든 자료는 영어로 씁니다.

## 제출 양식 입력값

화면에 입력하는 값은 영어입니다. "제안값"은 초안이며, "직접 채움"은 사람이 정해야 하는 값입니다.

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
| Forge 사용 경험 (필수)                       | 잘 된 점, 어려웠던 점, 개선할 점. 직접 작성 (예: `rovo:mcp` 의 `app.rovo` 메타데이터를 Forge CLI 16.0.0 스키마가 받지 않았던 점).                                                                                                                             |
| 사용한 AI 도구 (필수)                        | 직접 채움 (예: Claude Code).                                                                                                                                                                                                                                  |
| 대회로 새 기술을 얼마나 익혔는지 (필수)      | `Not at all` ~ `Significantly` 중 선택, 직접.                                                                                                                                                                                                                 |
| Forge/Atlassian 제품을 다시 쓸 가능성 (필수) | `Very unlikely` ~ `Very likely` 중 선택, 직접.                                                                                                                                                                                                                |
| 확인 체크 3개 (필수)                         | 성년, 참가 가능 지역 거주, 주최 측 소속 아님. 본인이 직접 확인하고 체크한다.                                                                                                                                                                                  |

### 4. Submit

마지막 단계(Submit)는 위 단계가 모두 채워진 뒤 열립니다.

## 붙여넣을 문구

위 표의 항목 가운데 사람이 정하지 않아도 되는 것을 실제 문구로 적었습니다. 코드와 README 에 있는 내용만 썼고, 설치 링크와 영상이 정해지면 `[...]` 자리를 바꿉니다. 아래는 Devpost 에 그대로 입력하는 영어 문구입니다.

### Project name

```
HDMI Log Analyzer
```

### Elevator pitch (169자)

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
- opens a **decision gate** before anything is written to Jira. It uses Atlassian Teamwork Graph, with a JQL fallback, to show open duplicates, past tickets in the same stage with their verified fix, known causes confirmed on earlier tickets, and the team that usually fixes this kind of failure. The engineer then chooses to create a new ticket, add the report to an existing one, or wait for more logs;
- writes the result as a ticket with an evidence comment and a short lab reproduction recipe, and shows the full analysis in an issue panel.

A Rovo agent offers the same flow in chat, and a read-only MCP server exposes the analysis and context lookup to external AI clients. Writing to Jira is only possible from the Rovo agent and the project page. Writing from chat is opt-in (off unless an administrator of the app turns it on), happens after the user agrees, and follows the decision gate: it never writes on hold.

## How we built it

Forge app (Node.js 22, UI Kit) with a project page, an issue panel, a Rovo agent with three actions, and a `rovo:mcp` module. The analysis is pure JavaScript and the Forge runtime declares no third-party external egress domains. Jira REST and Teamwork Graph are called through Forge's Atlassian APIs (with JQL fallback when Teamwork Graph is unavailable), and state lives in Jira issue properties and issue links. When enabled, `rovo:mcp` allows authorized external AI clients to connect and query allowed read-only analysis results.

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
2. Click "Load demo history" and confirm. This creates simulated past tickets and known-cause tickets so the decision gate has something to find. It only deletes tickets created earlier by this app in the same project with verified ownership metadata (`hdmi-demo-owner`). Older demo tickets without ownership metadata are skipped and should be deleted manually once.
3. Choose a built-in sample (or "Check my PC" to analyze your own Windows PC) and click Analyze. Follow the decision gate and create a ticket, or add evidence to a suggested ticket.
4. Open the created issue and click "HDMI Analysis" in the app menu next to the issue title to see the issue panel.
5. Optional, needs Rovo: open the "HDMI Evidence Agent" in Rovo chat and try "Analyze the built-in sample frl-fallback".
6. Optional: connect an MCP client to the app's MCP server. It lists two read-only tools, analyze-hdmi-log and find-related-context. No write tool is exposed.

Without Rovo, steps 1 to 4 still work in full. Teamwork Graph results fall back to Jira search when the graph returns nothing.
The owner team and assignee suggestion need an Atlassian Team linked to the project. Without one, the gate shows "No team linked" and suggests no assignee.
```

### How the project meets the main technology requirement

```
The app is built on Atlassian Forge (Node.js 22, UI Kit, Runs on Atlassian; the Forge runtime declares no third-party external egress domains) and integrates with four Atlassian capabilities:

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
What worked well: UI Kit with a resolver was enough to build a project page and an issue panel quickly, and Runs on Atlassian let us ship without declaring third-party external egress domains from the Forge runtime. The Rovo agent, action and MCP modules reuse the same functions, so the chat and authorized external read-only MCP clients see the same behaviour.

What was hard: Teamwork Graph is in preview, so field names and project identifiers needed trial and error on a real site, and we had to add a JQL fallback. The rovo:mcp metadata (app.rovo) required from 2027-01-05 was not accepted by the CLI schema until we upgraded to Forge CLI 16.2.0. A new issue also needs one click on the app menu before the issue panel opens.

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
