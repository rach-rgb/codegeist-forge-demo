# 데모 영상 시나리오

Codegeist 2026 제출용 데모 영상(YouTube 공개, 5분 미만, 영어 나레이션)의 시나리오입니다. 구현된 기능만 다루며, 화면 이름과 버튼 문구는 앱의 실제 영어 문구를 따릅니다. 앱 동작이 바뀌면 이 문서도 같이 고칩니다.

## 목표와 원칙

- 길이는 **3분 45초 안팎, 4분 45초 상한**입니다. 5분을 넘으면 심사 대상에서 빠질 수 있으므로 여유를 둡니다.
- **핵심 서사**: "재현 레시피 없는 티켓 → 지원팀과 엔지니어의 왕복 → No Trouble Found(NTF)로 끝나는 비용"을 증거 기반 티켓으로 줄입니다. 첫 25초에 이 문제를 말하고, 마지막까지 "증거 → 맥락 확인 → 사람이 확정"으로 돌아옵니다.
- **핵심 구간**은 분석 → 다음 단계(판정 게이트) → 기존 티켓에 추가입니다. 여기에 시간을 가장 많이 씁니다. 부가 기능(EDID 바이트 분해, 보고서 상세, 핀 점검 표)은 영상에서 줄이고 README에 남깁니다.
- 심사 항목(각 20%)을 한 번씩 분명히 보여 줍니다.
  - **기술 구현**: 입력 로그를 서버에서 분석하고, 입력이 바뀌면 결과가 달라지는 것(내 PC 보고서, 편집한 샘플)을 보여 줍니다. 장면 3의 실제 PC 보고서가 하드코딩 경로가 아님을 보이는 증거입니다.
  - **디자인**: 분석 요약, 연결 단계 그림, 다음 단계 탭, 이슈 패널을 깨끗한 화면으로 보여 줍니다.
  - **임팩트**: NTF 반품·재방문 비용과 중복 티켓이라는 실제 문제를 첫 30초에 말합니다.
  - **혁신성**: 분석 결과를 바로 티켓으로 만들지 않고 사람이 확인하는 판정 게이트, 근거 줄 검증(Guardrail)을 강조합니다.
  - **프레젠테이션**: 한 줄 문제 → 시연 → 한 줄 결론 순서로 구성하고, 화면 전환마다 자막을 둡니다.
- 보너스 카테고리: **Teamwork Graph**(다음 단계의 중복·원인·담당 팀·담당자 추천), **Rovo 에이전트**(`rovo:agent`), **MCP**(`rovo:mcp`)를 각각 한 장면 이상 보여 줍니다.
- 샘플 로그는 가상(Simulated)이며 화면에도 그렇게 표시됩니다. 영상에서 한 번 말합니다. 실제 데이터는 "Check my PC" 보고서(내 PC, 내 모니터)로 보여 줍니다.
- 개발 용어(키, 규칙 id, JSON)는 화면에도 나레이션에도 넣지 않습니다. 화면에 보이는 규칙 번호는 그대로 둡니다.

## 시간 배분

장면 4~7은 다시 녹화하고, 장면 8-2(MCP)는 새로 녹화합니다. 합계는 약 3분 45초입니다.

| 장면 | 내용                                  | 시간      | 누적 |
| ---- | ------------------------------------- | --------- | ---- |
| 1    | 문제 (NTF)                            | 0:00–0:20 | 0:20 |
| 2    | 한 줄 소개와 준비된 데모 이력         | 0:20–0:35 | 0:35 |
| 3    | Check my PC: 내 PC 보고서             | 0:35–0:59 | 0:59 |
| 4    | 샘플 로그 분석 (PC 드라이버 복구, R9) | 0:59–1:27 | 1:27 |
| 5    | 다음 단계 (Teamwork Graph): 핵심      | 1:27–2:02 | 2:02 |
| 6    | 기존 티켓에 추가                      | 2:02–2:22 | 2:22 |
| 7    | 이슈 패널, 원인 확정, Impact          | 2:22–2:57 | 2:57 |
| 8    | Rovo 에이전트                         | 2:57–3:19 | 3:19 |
| 8-2  | MCP: 외부 AI 도구에서 같은 분석       | 3:19–3:34 | 3:34 |
| 9    | 마무리                                | 3:34–3:44 | 3:44 |

## 장면별 스크립트

### 장면 1. 문제 (0:00–0:20)

- 화면: 모호한 티켓 예시("screen flickers after sleep")와 댓글 왕복(로그 없음, EDID 없음, 케이블 정보 없음). 마지막에 "No Trouble Found" 자막. (`video-source`의 카드 이미지)
- 나레이션:
  > "A customer says the screen flickers. Support has no log, no EDID, no cable information. Engineers ask back, the case bounces, and it often ends as No Trouble Found."

### 장면 2. 한 줄 소개와 준비된 데모 이력 (0:20–0:35)

- 화면: 앱 소개 그림(`docs/overview/overview.png`) 5초, 이어서 Jira 프로젝트 보드에서 사이드바 **HDMI Log Analyzer** 클릭. 프로젝트 페이지 상단의 **Demo history** 안내를 보여 주되, **Load demo history**는 녹화 전에 이미 실행해 둡니다.
- 나레이션:
  > "HDMI Log Analyzer turns raw handshake logs and display data into an evidence-backed Jira ticket, checked against past cases before anything is written. For this demo, the project already holds simulated past tickets and known causes."

### 장면 3. Check my PC: 내 PC 보고서 (0:35–0:59)

- 화면: **Log input**의 **Check my PC** 탭에서 스크립트 안내와 **Is this command safe?** 문구를 잠깐 보여 줌. PowerShell에서 보고서를 만들고 **Log**에 붙여 넣어 **Analyze**. 확인: PC 모델, GPU와 드라이버, 연결된 모니터 이름과 **Display check**. 일련번호가 나오지 않음.
- 편집: PowerShell 창의 사용자 폴더 경로를 가리고, 케이블 선택 구간은 뺍니다.
- 나레이션:
  > "This is my own PC and my own monitor. One command reads the model, the graphics driver and the display details, with the serial number removed. There are no connection events, so the app checks what the display advertises, and does not call it a failure diagnosis."

### 장면 4. 샘플 로그 분석 (0:59–1:27)

- 화면: **Try sample** 탭에서 증상 `No picture after waking from sleep`을 고르고 **Analyze**. 요약, 연결 단계 그림(PC 로그라 일부 단계는 "not visible"), **Problem found in this log line**, **Show report**의 재현 레시피를 보여 줌.
- 나레이션:
  > "This is a simulated log from a Windows PC. The graphics driver reset twice after sleep. This kind of log does not record the connection steps, so the app marks them as not visible instead of guessing. Every claim cites a log line, with a recipe to reproduce it."

### 장면 5. 다음 단계 (1:27–2:02) — 핵심

- 화면(35초, 다시 녹화):
  1. **Next step**의 **What to do** 탭: 과거 해결, 담당 팀·담당자 (8초)
  2. **Decision** 선택지의 `Add to an existing ticket (recommended)` (7초)
  3. **How we decided** 탭의 그림과 "via Teamwork Graph" (15초)
  4. 근거 티켓 링크 (5초)
- "via Jira search"가 보이면 **Load demo history** 뒤 몇 분 더 기다렸다가 다시 분석합니다.
- 장면 6에서 티켓이 바뀌므로 장면 4~7은 한 번에 이어서 녹화합니다.
- 나레이션:
  > "Before creating anything, the app checks Teamwork Graph and Jira history: is this a duplicate, what fixed it last time, and who should own it? Here an open ticket already exists, and two earlier cases were fixed."
- 보너스 심사를 위해 장면 5에서 **Teamwork Graph**라는 말을 분명히 하고, 영상 설명란에도 적습니다.

### 장면 6. 기존 티켓에 추가 (2:02–2:22)

- 화면: 추천된 `Add to an existing ticket`로 열린 티켓(R9)에 로그를 추가(**Add to existing ticket**). 완료 카드에서 재현 횟수가 늘어난 것과 이슈로 가는 링크를 보여 줌.
- 나레이션:
  > "So instead of a duplicate, the app recommends adding this log to the existing ticket. A person confirms, and it counts as a second report."
- 새 티켓 발행(`Open a new ticket`, **Ticket preview**, **Create Jira ticket**, **Case Confirmation**)은 영상에 넣지 않습니다. 필요하면 README의 설명으로 대신합니다.

### 장면 7. 이슈 패널, 원인 확정, Impact (2:22–2:57)

- 화면: 그 티켓의 앱 메뉴 **HDMI Analysis**에서 저장된 분석과 **Decision record**를 보여 주고 **Reproduction outcome (verdict)**에서 **Confirmed (reproduced, cause is right)** 클릭. **Root cause**에서 원인을 고르고 **Fix**에 `Updated the graphics driver and turned off fast startup`을 입력, **Fix verified: the symptom no longer reproduces**와 **Also move this ticket to Done**를 체크하고 **Save root cause**. 원인 티켓의 **HDMI Analysis**에서 **Impact**(연결 3건, 영향 모델·펌웨어·고객사, Latest fix)를 5초 이상 보여 줌.
- 나레이션:
  > "Back in the issue, the analysis lives next to the ticket. When engineers confirm the root cause, it links to a known cause, and the impact view shows the tickets, models and customers it touches."

### 장면 8. Rovo 에이전트 (2:57–3:19)

- 화면: **Ask Rovo**에서 **HDMI Evidence Agent**를 고르고 `Analyze the built-in sample frl-black. Is there already a ticket for it in this project, what fixed it before, and who should own it?`를 입력. 근거 로그 줄 번호, 과거 해결 티켓, 담당자를 보여 줌. 티켓 생성은 승인하지 않음. 응답 대기 구간은 편집으로 자름. 답에 "Search used:"가 나오면 일반 Rovo이므로 에이전트를 다시 고릅니다.
- 나레이션:
  > "The Rovo agent gives the same analysis and guardrails in chat, with the log lines, the past fixes and the owner. Nothing is written until a person agrees."

### 장면 8-2. MCP (3:19–3:34)

- 화면: 앱의 MCP 서버를 연결한 외부 AI 도구(예: Claude Code)에서 `Use the HDMI evidence tools on the built-in sample frl-black in project DP. What fixed it before, and who should own it?`를 입력. 도구 호출 이름(analyze-hdmi-log, find-related-context)과 답의 과거 해결 티켓, 담당자를 보여 줌. 대기 구간은 자르고, 도구 응답 원문은 펼치지 않음(계정 식별 값이 들어 있음).
- 나레이션:
  > "External AI tools reach the same analysis through MCP. They can read, but they cannot write."

### 장면 9. 마무리 (3:34–3:44)

- 화면: 앱 이름과 설치 링크, 3클릭 테스트 경로(**HDMI Log Analyzer** → **Load demo history** → **Analyze**). (`video-source`의 카드 이미지)
- 나레이션:
  > "No external servers, no hardware analyzer, no unverified guesses. Evidence first, human confirmed, built on Forge. Try it in three clicks."

## 제작 자료

| 자료                                                | 쓰는 곳                       |
| --------------------------------------------------- | ----------------------------- |
| [scene1-ticket.png](video-assets/scene1-ticket.png) | 장면 1: 티켓과 댓글 왕복      |
| [scene1-ntf.png](video-assets/scene1-ntf.png)       | 장면 1: No Trouble Found 자막 |
| [overview.png](overview/overview.png)               | 장면 2: 앱 소개 그림          |
| [scene9-end.png](video-assets/scene9-end.png)       | 장면 9: 마무리 (설치 링크 전) |
| [narration.en.txt](video-assets/narration.en.txt)   | 영어 나레이션 전문            |

## 컷 편집표

녹화 원본은 저장소에 두지 않습니다. 시간은 원본 기준이며 2~5초 오차가 있습니다. 편집본(`-edited`)은 브라우저 윗부분을 자르고 계정 정보를 가린 1920×1080 영상이며 길이는 원본과 같습니다.

| 파일    | 원본 구간    | 장면 | 내용                                          | 편집                    |
| ------- | ------------ | ---- | --------------------------------------------- | ----------------------- |
| s3      | 0~8초        | 2    | 보드에서 HDMI Log Analyzer 열기               |                         |
| s3      | 19~27초      | 3    | PowerShell 실행, 보고서 붙여넣기              |                         |
| s3      | 36~46초      | -    | 케이블 선택                                   | 삭제                    |
| s3      | 48~64초      | 3    | Display check                                 |                         |
| 재녹화  | 녹화 후 기입 | 4~7  | 샘플 분석부터 Impact까지 한 번에 (s4567 대체) | 로딩 삭제               |
| s8      | 21~40초      | 8    | HDMI Evidence Agent의 답                      | 앞의 대기 구간은 줄이기 |
| 새 녹화 | 녹화 후 기입 | 8-2  | MCP 도구 호출과 답                            | 대기 구간 삭제          |

## 데모 환경 준비

프로젝트 파일의 `skills/hdmi-demo-environment-setup/SKILL.md` 절차를 따릅니다(저장소에는 두지 않음). 요약:

- 사이트: `one-atlas-kjct.atlassian.net`. 녹화는 팀 관리 프로젝트 **DP**(Demo Project) 기준입니다. 기존 프로젝트 HT에는 사용자 계정에 이슈 삭제 권한이 없어 오래된 데모 티켓 21건이 남아 있습니다. HT에서는 **Load demo history**가 거부되므로 쓰지 않습니다.
- 팀 3개가 DP에 **기여하는 팀**으로 연결돼 있어야 담당 팀·담당자 추천이 나옵니다: Display Link Team(Ada Isadora, Max Taylor, Kevin Campbell), Display Firmware Team(Cassi Owens, Emma Paris, Ryan Lee), Source Platform Team(Jennifer Evans, Mitch Davis, Alana Grant).
- **Load demo history**를 한 번 실행해 과거 티켓 15건과 알려진 원인 10건을 만듭니다. 기대 결과: 해결된 티켓은 Done이고 팀원별로 배정되며, 열린 티켓이 중복 시연에 쓰입니다.
- 장면 4~7은 시드 이력의 열린 R9(PC 드라이버 복구) 티켓에 로그를 추가하고 Done으로 옮깁니다. 다시 찍기 전에는 **Load demo history**를 다시 실행합니다(이전 데모 티켓 삭제 권한 필요). 티켓 번호는 실행할 때마다 바뀝니다.

## 원본 영상 수집 계획

장면별로 필요한 원본(화면 녹화, 정지 화면, 소리)과 누가 얻는지를 정리합니다. **직접**은 Claude 세션이 내장 브라우저·저장소·Jira 연결로 얻을 수 있는 것, **사용자 조작**은 사용자의 PC나 계정에서 사람이 해야 하는 것입니다. 화면 동영상 녹화와 마이크 녹음은 Claude가 할 수 없으므로 모두 사용자 조작입니다.

| 장면 | 필요한 원본                             | 직접                                                               | 사용자 조작                                              |
| ---- | --------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| 1    | 모호한 티켓과 댓글 왕복 화면, 제목 카드 | 가상 티켓 문구 작성, 정지 화면 제작                                | 영상 편집기에서 자막 배치                                |
| 2    | `overview.png`, 프로젝트 페이지 화면    | `docs/overview/overview.png` 사용, 데모 환경 상태 점검과 정지 화면 | 화면 녹화                                                |
| 3    | 내 PC·모니터 보고서와 분석 화면         | 없음(내 PC에서만 가능)                                             | PowerShell 실행, 붙여넣기, 화면 녹화, 일련번호 가림 확인 |
| 4    | 샘플 분석 화면                          | 녹화본 검토                                                        | 화면 녹화                                                |
| 5    | Next step 두 탭, 중복·원인              | 샘플별 추천 결과 확인, 녹화본 검토                                 | 화면 녹화                                                |
| 6    | 기존 티켓에 추가, Case Confirmation     | 녹화본 검토                                                        | 화면 녹화(실제 로그 추가 포함)                           |
| 7    | 이슈 패널, 원인 확정, Impact            | 사전 점검(스크린샷)                                                | 화면 녹화                                                |
| 8    | Rovo 채팅, MCP 도구 호출                | MCP 도구 응답 점검                                                 | Rovo 채팅과 외부 AI 도구 화면 녹화                       |
| 9    | 설치 링크 카드                          | 카드 이미지 제작                                                   | 편집                                                     |
| 전체 | 나레이션 음성, 자막                     | 영어 나레이션 문구 다듬기, 자막(SRT) 초안                          | 음성 녹음, YouTube 공개 업로드                           |

수집 순서:

1. **사이트 준비(직접·사용자)**: 최신 `main` 배포는 사용자 PC의 `forge` 로그인이 필요합니다. 이어서 DP 프로젝트에서 **Load demo history**를 실행하고 팀 연결을 확인합니다.
2. **점검(직접)**: 장면에 쓸 샘플의 추천 결과를 확인하고 녹화본을 검토합니다. 화면이 이 문서와 다르면 문서를 고칩니다.
3. **본 녹화(사용자 조작)**: 장면 순서대로 녹화합니다. 내 PC 보고서(장면 3)와 Rovo(장면 8)는 사용자 계정이 필요합니다.
4. **편집(사용자 조작)**: 컷 편집, 나레이션 합성, 자막(SRT), 4분 45초 이하 확인, YouTube 공개 업로드.

## 녹화 체크리스트

### 사전 준비

- [ ] 최신 `main` 을 배포하고 `forge install --upgrade` 로 scope 를 반영했다. 사이트 만료일(2027-03-05) 전에 녹화한다.
- [ ] 위 "데모 환경 준비"를 마쳤다(DP 프로젝트, 팀 연결, 데모 이력).
- [ ] 장면 4에서 쓸 샘플이 `Add to an existing ticket`을 추천하는지 확인했다. 패널은 미리 열어 두지 않는다.
- [ ] 장면 3: Windows PC에서 **Check my PC** 보고서를 미리 한 번 실행해 두고, 모니터 이름 외에 개인 식별 값이 없는지 확인했다.
- [ ] 장면 8: Rovo가 켜진 사이트에서 **HDMI Evidence Agent**를 골랐는지 확인했다. 답에 근거 로그 줄과 담당 팀이 없으면 다시 찍는다.
- [ ] 알림, 북마크 바, 개인 이메일, 다른 탭이 화면에 나오지 않게 한다. 새 브라우저 프로필을 쓴다.

### 녹화 설정

- [ ] 16:9, 30fps 이상, 영어 UI. 4K 화면은 브라우저를 150~200%로 확대하거나 편집에서 보여 줄 영역을 확대한다.
- [ ] 마이크 테스트 후 나레이션은 따로 녹음해 합친다(실수 편집이 쉬움). 영어 자막을 함께 넣는다.
- [ ] 클릭 위치를 알 수 있게 커서 강조를 켠다.
- [ ] 로딩이 5초를 넘는 구간은 컷 편집한다.

### 편집·업로드

- [ ] 최종 길이가 **4:45 이하**다(5:00 미만 필수).
- [ ] "Simulated" 샘플임을 한 번 말했고, 실제 PC 보고서를 한 번 보여 줬다.
- [ ] 보너스 대상 말(Teamwork Graph, Rovo, MCP)이 나레이션에 들어갔다.
- [ ] 영어 자막(SRT)을 올렸다.
- [ ] YouTube **공개(Public)** 로 올리고, 로그아웃한 브라우저에서 재생되는지 확인했다.
- [ ] 제출 양식의 영상 링크와 설명(영어)에 같은 URL을 넣었다. 마감은 2026-12-23 05:00 KST 이며 마감 뒤에는 수정할 수 없다.

## 열린 항목

- 설치 링크를 만들어 장면 9와 제출 양식에 넣습니다.
- 장면별 시간은 연습 녹화 뒤 다듬습니다. 넘치면 장면 7의 verdict와 장면 4의 보고서를 먼저 줄입니다.
