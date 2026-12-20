# Devpost 제출 값 (Codegeist 2026)

Devpost 제출 양식에 입력해야 하는 값만 정리했습니다. 양식의 입력란은 2026-12-09 에 내 제출 초안(Draft)에서 직접 읽었고, 팀 추가 단계는 건너뜁니다(혼자 제출). 규정은 주최 측이 바꿀 수 있으므로 제출 전에 양식을 다시 확인합니다.

## 제출 요건 요약

- Forge 앱이어야 하고 Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph, Rovo 중 하나 이상과 통합합니다.
- 필수 자료는 설치 링크, 테스트 안내, YouTube 공개 데모 영상(5분 미만), 기능 설명, 기술 요건 충족 설명, 카테고리와 보너스상 선택입니다.
- 모든 자료는 영어로 씁니다.

## 제출 양식 입력값

화면에 입력하는 값은 영어입니다. "제안값"은 초안이며, "직접 채움"은 사람이 정해야 하는 값입니다.

### 1. Project overview

| 입력란                | 제한                       | 제안값                                                                                                                                                                                                    |
| --------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project name (필수)   | 60자                       | `HDMI Log Analyzer`                                                                                                                                                                                       |
| Elevator pitch (필수) | 200자                      | `Skip manual log gathering: HDMI logs become evidence-backed Jira tickets. On customer VoC, it finds similar past tickets, suggests an owner and passes prior fix context for faster root-cause finding.` |
| Thumbnail             | JPG/PNG/GIF, 5MB, 3:2 권장 | `docs/devpost/thumbnail.png` (2400×1600) 를 올린다                                                                                                                                                        |

### 2. Project details

| 입력란                             | 제안값                                                                                                                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| About the project (필수, Markdown) | 영감, 배운 점, 만든 방법, 어려웠던 점 순으로 작성. 루트 `README.md` 의 소개와 규칙 기반 판정(LLM 없음), 판정 게이트, Rovo 에이전트, 읽기 전용 MCP 를 근거로 쓴다. 합성 로그임을 명시한다. |
| Built with (필수, 태그 25개까지)   | `forge`, `atlassian-forge`, `jira`, `teamwork-graph`, `rovo`, `mcp`, `ui-kit`, `react`, `javascript`, `nodejs`                                                                            |
| "Try it out" links                 | 설치 링크, GitHub 저장소 `https://github.com/rach-rgb/codegeist-forge-demo`                                                                                                               |
| Image gallery                      | 최대 15장, 3:2 권장. `docs/devpost/gallery/` 의 6장(모두 2400×1600)을 아래 순서대로 올리고, 이미지마다 Caption 문구를 붙인다(140자 이하). 직접 업로드                                     |
| Demo video URL (필수)              | `https://youtu.be/9ku9RxVT8fw` (YouTube 공개 영상만 허용, 첫 5분만 심사)                                                                                                                  |

#### Image gallery 순서

| 순서 | 파일                                | 보여 주는 기능                                     | Caption (붙여넣을 문구)                                                                                                                    |
| ---- | ----------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | `gallery-1-loop.png`                | PC → Teamwork Graph → Jira 티켓 → 담당자 흐름      | `One loop from PC to fix: HDMI logs flow through Teamwork Graph into a Jira ticket and back to the reporter with the resolution.`          |
| 2    | `gallery-2-check-my-pc.png`         | 수집기로 내 PC 로그·EDID 를 붙여 넣은 Check my PC  | `Check my PC: a read-only Windows script collects GPU, driver, display, EDID and recent display events. Paste the report and analyze.`     |
| 3    | `gallery-3-log-analysis.png`        | 로그 기반 단계 판독과 상세 보고서                  | `Log-based reading: each HDMI stage is checked against the log, the failing line is pinned, and the report adds bandwidth and pin checks.` |
| 4    | `gallery-4-teamwork-graph-gate.png` | Teamwork Graph 맥락을 쓴 What to do·How we decided | `Teamwork Graph context: similar tickets, past fixes and who fixed them decide the next step, joining DP-73 instead of a duplicate.`       |
| 5    | `gallery-5-issue-panel.png`         | Jira 이슈 안의 HDMI Analysis 패널                  | `Inside the Jira issue: the HDMI Analysis panel shows the diagnosis, stage map and failing log line next to the ticket details.`           |
| 6    | `gallery-6-rovo-agent.png`          | Rovo 채팅의 HDMI Evidence Agent                    | `Ask Rovo: the HDMI Evidence Agent reads the log, cites key lines and past fixes, and names the team and person to ask.`                   |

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

### Elevator pitch (199자)

```
Skip manual log gathering: HDMI logs become evidence-backed Jira tickets. On customer VoC, it finds similar past tickets, suggests an owner and passes prior fix context for faster root-cause finding.
```

### About the project

```markdown
## Inspiration

When a display stays black, the support ticket usually says "no signal" and carries a screenshot. Engineers then ask for logs, cables and firmware versions over several rounds, and the same failure gets filed again as a new ticket because nobody can see that it was solved last month.

## What it does

HDMI Log Analyzer is a Jira app that turns a customer's display problem into a ticket that already has the evidence, the history and an owner.

- **No hunting for logs.** On Windows, one small read-only script collects the PC and display details, the display's own description of its capabilities (EDID) and recent display events. Logs from other sources can be pasted in.
- **Evidence, not guesses.** The app follows the connection step by step (plug detection, display handshake, link speed negotiation, copy protection, video) and applies fixed rules, and every statement cites a real log line.
- **A decision gate before anything is written.** Using Atlassian Teamwork Graph (with a Jira search fallback) and Jira history, the app checks open duplicates, linked teams and team members, earlier tickets with the same kind of failure and their verified fix, and the team that usually resolves it. A person then chooses to create a new ticket, add the report to an existing one, or ask for more logs.
- **The right owner, with context.** The ticket is created with an evidence comment, a short lab reproduction recipe and a suggested assignee, and the full analysis is shown in an issue panel.

A Rovo agent offers the same flow in chat, and a read-only MCP server lets external AI clients use the analysis and the context lookup.

## How we built it

Forge app (Node.js 22, UI Kit) with a project page, an issue panel, a Rovo agent with three actions, and a `rovo:mcp` module. The analysis is pure JavaScript and the Forge runtime declares no third-party external egress domains. Jira REST and Teamwork Graph are called through Forge's Atlassian APIs (with JQL fallback when Teamwork Graph is unavailable), and state lives in Jira issue properties and issue links. When enabled, `rovo:mcp` allows authorized external AI clients to connect and query allowed read-only analysis results.

## Challenges

- A PC log is thin evidence. Windows does not record the display handshake, so a PC report alone rarely points to a cause. We fill that gap with context from Teamwork Graph: earlier tickets with the same kind of failure, the fixes that were verified, and the team that usually resolves it.
- Context has to arrive where the decision is made. Instead of a separate search, the decision gate shows that history before a ticket is created, so the engineer chooses between a new ticket, adding to an existing one, or asking for more logs.
- Teamwork Graph is in preview, so field names and project identifiers needed trial and error on a real site. We built the lookup to fall back to Jira search, so the decision gate always shows history even when the graph returns nothing.

## What we learned

- **Context changes behaviour more than a better template does.** Showing past fixes, open duplicates and the usual owner before a ticket is created made the decision gate matter more than polishing the ticket itself.
- **Use AI to explain, not to decide.** The verdict comes from fixed rules, and the Rovo agent explains it and walks the engineer through the next step. That kept results repeatable and easy to test.

## Notes for judges

All sample logs and demo tickets are simulated. The app creates demo history with one click so the decision gate can be tried on an empty project.
```

### Built with

```
forge, atlassian-forge, jira, teamwork-graph, rovo, mcp, ui-kit, react, javascript, nodejs
```

### Try it out links

```
Install: https://developer.atlassian.com/console/install/a7da947d-0c96-4173-b7c0-4933aa01db30?signature=AYABeKhIxODW5ztuLKkZqOvkvQEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBYVa1ryogM6dM2yq8BFnzfwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKh3LHdd%2F02rDfd9vQIBEIA7pP0bw%2BGWk3Ut1yN0hBeBo7iwendyA9HyVovajKd63jT3jwTjRzAas9cVLAU5tpVfMtXyaCvMk%2FyaZBkAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgG7ztgJHaw1ZCzzLZzE1jT6AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM5S%2FnECwv0Plc8v5LAgEQgDtLR%2Fa5nyFn9AqTgho1PqTcQtHHnpV7c8EaTx5uWpsaKPLZEYKRnZrbtk2r64HE%2BaCdvuOise%2FozQ92LAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZUNZCgb65UuJspc87NEh4EAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzsHFeElcMVtthPqv4CARCAO4BSXVR7FWwPul2Z5smwMPBKgRR6cvULTj6Qi51Fkabi%2BrQb3AZYoeu9ydaYK9E864%2BZa32oKAplWv9rAgAAAAAMAAAQAAAAAAAAAAAAAAAAADun1pHvimDD7zQI3hA2%2BNb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJNXlCjUiadpRGddVJhMUDsj79KDeYxc45WVdKnON0yRfVO94pGpV1STITsDS9NZhg6a2sdw4vU7wqJZXS3P85RW90%3D&product=jira
Demo site: https://one-atlas-kjct.atlassian.net/jira/software/projects/DP/boards/212
Source: https://github.com/rach-rgb/codegeist-forge-demo
```

### Testing instructions

```
Requirements: a Jira Software project where you can create issues. Steps 1 to 4 need no external accounts, API keys or configuration. Steps 5 and 6 (optional) need Rovo on the site, and step 6 also needs an Atlassian site admin.

Install the app with the install link on a developer site where Rovo is turned on, for example a Forge developer demo site (forge site provision). On sites without Rovo, such as Free or new trial sites, the Rovo agent does not appear. A demo project with history already loaded is on the demo site above.

Part 1: the app in Jira
1. Open the project and click "HDMI Log Analyzer" in the sidebar.
2. Click "Load demo history" and confirm. This creates simulated past tickets and known-cause tickets so the decision gate has something to find. It only deletes tickets created earlier by this app in the same project with verified ownership metadata (`hdmi-demo-owner`). Older demo tickets without ownership metadata are skipped and should be deleted manually once.
3. On "Try sample" choose a symptom (or "Check my PC" to analyze your own Windows PC) and click Analyze. Follow the decision gate and create a ticket, or add evidence to a suggested ticket.
4. Open the created issue and click "HDMI Analysis" in the app menu next to the issue title to see the issue panel.

Part 2: Rovo agent (optional, needs Rovo)
5. Open Rovo chat, choose the "HDMI Evidence Agent" and try these prompts, one at a time:
   - "Analyze the built-in sample frl-fallback"
   - "Is there already a ticket for this HDMI failure in project DP?" (use your project key)
   - "Analyze the built-in sample frl-black and find related tickets in project DP"
   - "Analyze the log in issue DP-12" (use a ticket that has an HDMI log in its description or comments)
   The agent explains the verdict, quotes the exact log lines, and names the open duplicate, past fixes and the owner team from Teamwork Graph and Jira history. It never writes to Jira unless chat writing is turned on and you agree.

Part 3: MCP from an external AI such as Claude (optional)
6. The app's rovo:mcp module exposes two read-only tools, analyze-hdmi-log and find-related-context, to external AI clients. No write tool is exposed. External access is off by default.
   a. In Atlassian Administration open Apps > Sites > (your site) > Connected apps, select "HDMI Log Analyzer", and under Tools turn on both tools.
   b. Add the server to your client. In Claude Code:
      claude mcp add --transport http hdmi-evidence https://mcp.atlassian.com/forge/a7da947d-0c96-4173-b7c0-4933aa01db30
      Then run /mcp, sign in with your Atlassian account in the browser and approve access for the site where the app is installed. Other MCP clients that support remote HTTP servers with OAuth (for example Claude Desktop custom connectors or Cursor) use the same URL.
   c. Ask the client, for example:
      - "Use analyze-hdmi-log on the built-in sample frl-fallback and explain the failure."
      - "Analyze this HDMI log and, if the verdict is an issue, call find-related-context for project DP." (then paste a log from the app's samples)
      - "I only have this EDID dump: <hex>. What display modes does it support?" (analyze-hdmi-log accepts edidHex)
   The client gets the same structured diagnosis, guardrails and related tickets that the app and the Rovo agent use, so Claude can explain the result or draft a ticket text for you. Writing a ticket stays in the app or in Rovo chat.

Notes
- Without Rovo, steps 1 to 4 still work in full. Teamwork Graph results fall back to Jira search when the graph returns nothing.
- The owner team and assignee suggestion need an Atlassian Team linked to the project. Without one, the gate shows "No team linked" and suggests no assignee.
- Samples and demo tickets are simulated: synthetic logs and fictional devices.
```

### How the project meets the main technology requirement

```
The app is built on Atlassian Forge (Node.js 22, UI Kit, Runs on Atlassian; the Forge runtime declares no third-party external egress domains) and integrates with four Atlassian capabilities:

- Jira: a project page (jira:projectPage) for analysis and the decision gate, and an issue panel (jira:issuePanel) for the stored analysis. Tickets, comments, issue links and issue properties are read and written through the Jira REST API, including past resolutions, known causes and resolution counts used to rank the owner team and assignee.
- Teamwork Graph: the decision gate reads the graph (projects, issues, teams, users) to find open duplicate candidates (with Jira search fallback) and the Atlassian teams and team members linked to the project.
- Rovo: a rovo:agent with three actions that runs the same analysis and gate in chat.
- Atlassian MCP: a rovo:mcp module that exposes only the two read-only tools to external AI clients.
```

### Why this category

```
Apps for Specialized Industries: the app encodes domain knowledge from display and consumer-electronics hardware work (HDMI link training, EDID, HDCP) in a Jira workflow, so hardware support engineers get the context they need before filing or triaging a ticket.
```

### Forge 사용 경험 (초안, 직접 고쳐 쓴다)

```
What worked well: Integrating with Jira and Rovo was smooth. One resolver-based codebase serves a project page, an issue panel, a Rovo agent and an MCP server, so chat and external AI clients give the same answer as the UI. Runs on Atlassian let us ship with no infrastructure and without declaring third-party external egress domains.

What was hard: Teamwork Graph was hard to test. A new site has no history, so we could not tell a bug from an empty result, and we had to write a seed for past tickets, teams and known causes, plus a Jira search fallback. Its preview API also needed trial and error, and a query occasionally failed.

What we would improve: sample data or a sandbox for Teamwork Graph, a local way to test Rovo actions and MCP tools, and clearer errors when a graph query fails.
```

### Which AI tools

```
Claude Code (Anthropic Claude) for code, tests and documentation, and Rovo for the in-product agent.
```

### 직접 정해야 하는 값

- 영상 URL, 썸네일과 이미지.
- 거주 국가, 카테고리와 보너스상 최종 선택, 시작일 확인.
- 대회로 익힌 정도와 재사용 의향(선택 목록), 확인 체크 3개.
- Forge 사용 경험은 위 초안이 실제 경험과 맞는지 확인하고 고친다.
