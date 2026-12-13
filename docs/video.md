# 데모 영상 시나리오

Codegeist 2026 제출용 데모 영상(YouTube 공개, 5분 미만, 영어 나레이션)의 시나리오입니다. 구현된 기능만 다루며, 화면 이름과 버튼 문구는 앱의 실제 영어 문구를 따릅니다. 앱 동작이 바뀌면 이 문서도 같이 고칩니다.

## 목표와 원칙

- 길이는 **4분 30초 목표, 4분 50초 상한**입니다. 5분을 넘으면 심사 대상에서 빠질 수 있으므로 여유를 둡니다.
- 심사 항목(각 20%)을 한 번씩 분명히 보여 줍니다.
  - **기술 구현**: 하드코딩 없이 입력 로그를 서버에서 분석하고, 실제 PC 리포트(`Check my PC`)와 EDID 바이트 해독이 그대로 동작함을 보여 줍니다.
  - **디자인**: 단계 다이어그램, 판정 게이트, 이슈 패널을 깨끗한 화면으로 보여 줍니다.
  - **임팩트**: "No Trouble Found" 재현 실패와 중복 티켓이라는 실제 문제를 첫 30초에 말합니다.
  - **혁신성**: 분석 결과를 바로 티켓으로 만들지 않고 사람이 확인하는 판정 게이트, 인용·인과 검증기를 강조합니다.
  - **프레젠테이션**: 한 줄 문제 → 시연 → 한 줄 결론 순서로 구성하고, 화면 전환마다 자막을 둡니다.
- 보너스 카테고리: **Teamwork Graph**(판정 게이트의 담당 팀 추천과 맥락), **Rovo 에이전트**와 **MCP**(`rovo:agent`, `rovo:mcp`)를 각각 한 장면 이상 보여 줍니다.
- 데모 로그가 가상(Simulated)임은 숨기지 않고 한 번 말합니다. 실제 장치 시연은 **Check my PC** (`Check-MyPC.ps1`) 장면에서 보여 줍니다.
- 개발 용어(키, 규칙 id, JSON)는 화면에도 나레이션에도 넣지 않습니다. 단, 규칙 번호(R4 등)는 앱 화면에 보이는 그대로는 괜찮습니다.

## 시간 배분

| 장면 | 내용                          | 시간      | 누적 |
| ---- | ----------------------------- | --------- | ---- |
| 1    | 문제와 한 줄 소개             | 0:00–0:25 | 0:25 |
| 2    | 데모 이력 불러오기            | 0:25–0:45 | 0:45 |
| 3    | 로그 입력과 분석              | 0:45–1:25 | 1:25 |
| 4    | Next step (Teamwork Graph)    | 1:25–2:15 | 2:15 |
| 5    | 티켓 발행과 Case Confirmation | 2:15–2:40 | 2:40 |
| 6    | 이슈 패널                     | 2:40–3:20 | 3:20 |
| 7    | 원인 확정과 알려진 원인       | 3:20–3:45 | 3:45 |
| 8    | 인과 검증기 (Guardrail)       | 3:45–4:00 | 4:00 |
| 9    | 내 장치로 해 보기             | 4:00–4:15 | 4:15 |
| 10   | Rovo 에이전트와 MCP           | 4:15–4:40 | 4:40 |
| 11   | 마무리                        | 4:40–4:50 | 4:50 |

## 장면별 스크립트

### 장면 1. 문제와 소개 (0:00–0:25)

- 화면: 제목 카드(앱 이름, "Codegeist 2026"), 이어서 Jira 프로젝트 사이드바에서 **HDMI Log Analyzer** 클릭.
- 나레이션:
  > "A flickering screen, a black display after a cable swap. Support sends a raw HDMI log, and engineering says: no trouble found, can't reproduce. HDMI Log Analyzer turns that log into evidence, checks what your team already knows through Teamwork Graph, and lets a human confirm before anything is written to Jira."

### 장면 2. 데모 이력 불러오기 (0:25–0:45)

- 화면: 프로젝트 페이지의 **Demo history** → **Load demo history** 클릭, 확인 문구가 나오면 승인. 완료 메시지(`Created N demo ticket(s)`)를 잠깐 보여 줌. 시연 중 대기 시간이 길면 영상에서 컷 편집으로 줄입니다.
- 나레이션:
  > "To make the demo judge-friendly, one click seeds twelve past tickets and nine known causes, all marked as simulated. They are real Jira issues, assigned to real team members, so the next steps use real context."

### 장면 3. 로그 입력과 분석 (0:45–1:25)

- 화면: **1. Log input**의 **Try sample** 탭에서 증상(`No picture on TV via soundbar after switching to 4K120`) 선택, 필요 시 **Connection details (optional)**에서 케이블/어댑터 선택 → **Analyze**.
- 분석 결과를 위에서 아래로 천천히 스크롤: **What is happening on your PC**, **Connection steps**(HPD → EDID → Link → HDCP → Video), **Your connection**, **Possible causes**. 이어서 **Show details**를 눌러 EDID 디코딩, 대역폭 호환 검사, 5줄 재현 레시피를 펼쳐 보여 줌(기본은 접혀 있음). 상단 **Expert mode** 토글로 일반 보기와 상세 보기가 전환되는 것도 잠깐 보여 줌.
- 나레이션:
  > "The analysis is a deterministic state machine plus rules. It reads link training, EDID bytes and bandwidth, and tells us this failure happens at the Link stage, not in the cable alone. Every claim cites log lines, and Expert mode lets engineers inspect every decoded signal."

### 장면 4. Next step (1:25–2:15)

- 화면: **3. Next step** 카드의 두 탭을 순서대로 보여 줌:
  1. **What to do** 탭: 해결책/점검 안내, **How your report is handled**(`ProgressTracker`), 알려진 원인(`Known causes`) 요약.
  2. **How we decided** 탭: 다섯 칸 흐름 그림(현재 로그 → 유사 티켓 → 알려진 원인 → 해결한 사람 → 다음 단계), 설명, 근거 티켓 링크.
- **Decision** 선택지 3개(새 티켓, 기존 티켓에 합류, 보류)를 커서로 짚고, 추천 담당 팀과 추천 담당자도 함께 짚음. 정상 로그(`Normal`)이면 Next step이 열리지 않으므로 이 장면에는 쓰지 않음.
- 나레이션:
  > "Before writing anything, the app asks Teamwork Graph what already exists: open duplicates, past resolutions at the same stage, known causes with their verified fixes, and which team and which person resolved similar issues. If Teamwork Graph is unavailable it falls back to search. The app recommends, but the human decides."
- 이 장면에서 반드시 **Teamwork Graph**라는 말을 두 번 이상 합니다(보너스 심사).

### 장면 5. 티켓 발행 (2:15–2:40)

- 화면: 새 티켓 발행 → 발행 전 **Ticket preview**에서 자동 배정 선택창을 잠깐 보여 줌. 발행 직후 프로젝트 페이지 아래에 나타나는 **Case Confirmation** 카드(재현 레시피, 연결된 하드웨어 구성)를 보여 준 뒤, 생성된 이슈로 이동해 요약, 우선순위, 본문(Description)에 들어간 근거·대역폭·재현 레시피를 보여 줌. 기존 티켓에 합류(**Add to an existing ticket**)하면 중복 티켓 대신 근거 코멘트가 붙는 것도 한 문장으로 언급(코멘트는 이때만 추가됨).
- 나레이션:
  > "The ticket arrives with its evidence, a priority, and a five-line reproduction recipe, so the lab can't say it couldn't reproduce it. The server re-analyzes the log itself, and a validator blocks unsupported claims before they reach Jira."

### 장면 6. 이슈 패널 (2:40–3:20)

- 화면: 이슈 제목 옆 앱 메뉴에서 **HDMI Analysis** 클릭(새 이슈에서는 한 번 눌러야 열림 — 미리 한 번 열어 둔 상태로 녹화하지 않도록 주의). 단계 다이어그램, 핀 단위 점검, EDID 바이트 분해, 영상 모드 점검, 원본 로그, 판정 기록, Verdict 버튼(**Confirmed / Rejected / Needs more data**) 클릭.
- 데모 이력 티켓 중 분석이 없는 이슈를 열어 **Load sample analysis into this issue** 버튼을 한 번 보여 주고, 막다른 길이 없음을 말합니다.
- 나레이션:
  > "Back in the issue, the same analysis lives next to the ticket. Engineers can inspect pins, EDID bytes and the video mode, then record whether the reproduction was confirmed. Those verdicts build the history the gate learns from."

### 장면 7. 원인 확정과 알려진 원인 (3:20–3:45)

- 화면: 패널의 **Root cause**에서 알려진 원인 티켓을 고르거나 새로 만들고 수정안과 검증 여부를 입력하고, 필요하면 **Also move this ticket to Done**를 체크 → 저장. 원인 티켓과 사례 티켓이 이슈 링크로 이어진 것을 보여 주고, 원인 티켓을 열어 **Impact** 현황(연결 티켓·미해결 수·해결 수·검증된 수정 수)을 3초 보여 줌. 이어서 프로젝트 페이지로 돌아가 같은 계열 로그를 다시 분석하면 Known causes 순위와 "같은 싱크 모델·펌웨어" 경고가 나오는 것을 보여 줌.
- 나레이션:
  > "Confirming a root cause links the case to a known cause with the fix. Next time a similar log comes in, the gate ranks that cause first and warns when the same display model and firmware show up again. Cases and causes are plain Jira links, so Teamwork Graph and Rovo see the same relationships."

### 장면 8. 인과 검증기 (3:45–4:00)

- 화면: 분석 화면에서 **Show details**를 펼친 뒤 **Evidence check** 섹션의 **Test an unsupported claim** 클릭 → 존재하지 않는 줄 인용(`L99`)과 과장 표현("proves that", "100% confirmed")이 차단되는 결과.
- 나레이션:
  > "Trust matters more than fluency. A claim that cites a line that doesn't exist, or says 'proves that', is blocked by the validator."

### 장면 9. 내 PC로 해 보기 (4:00–4:15)

- 화면: **1. Log input**의 **Check my PC** (`Windows only`) 탭에서 `Check-MyPC.ps1` 다운로드 및 실행 명령 안내를 보여 줌. 실제 Windows PC에서 실행해 얻은 리포트(또는 EDID hex)를 **Log** 칸에 붙여 넣고, PC 사양·연결된 디스플레이 EDID(일련번호 제거됨)·영상 모드 확인 결과를 보여 줌. 개인정보가 보이지 않도록 확인 후 녹화.
- 나레이션:
  > "It also works on your own Windows PC. A single read-only PowerShell script collects your display EDID, video mode and recent sleep or driver events with no installation, and checks what your hardware truly supports in seconds."

### 장면 10. Rovo 에이전트와 MCP (4:15–4:40)

- 화면: Rovo 채팅에서 **HDMI Evidence Agent**를 열고 로그를 붙여 넣어 분석 → 관련 티켓 확인 → "create a ticket" 요청 시 동의 후 생성(또는 게이트 링크 안내). 이어서 외부 MCP 클라이언트(IDE)에서 `hdmi-evidence` 서버에 연결해 읽기 전용 도구 2종(`analyze-hdmi-log`, `find-related-context`)만 노출됨을 확인하고, `analyze-hdmi-log`와 `find-related-context`를 호출하는 화면을 5~8초 보여 줌. Rovo가 꺼진 사이트에서도 앱 단독으로 동작함을 한 문장으로 언급.
- 나레이션:
  > "The same analysis and guardrails are available to the Rovo agent in chat and, read-only, to external tools through MCP, so engineers can triage from wherever they work."

### 장면 11. 마무리 (4:40–4:50)

- 화면: 앱 이름과 설치 링크 / 저장소 주소 카드.
- 나레이션:
  > "No external servers, no hardware analyzer, and no unverified guesses. HDMI Log Analyzer: evidence first, human confirmed, built on Forge."

## 녹화 체크리스트

### 사전 준비

- [ ] 공용 데모 사이트(`one-atlas-kjct.atlassian.net` 또는 `one-atlas-zwom.atlassian.net`, production 환경)에 최신 `main` 을 배포하고 `forge install --upgrade` 로 scope 를 반영했다. 사이트 만료일(2027-03-05) 전에 녹화한다.
- [ ] 프로젝트에 Atlassian 팀(Link / Firmware 담당)이 **기여하는 팀**으로 연결돼 있고 팀원이 있다(없으면 담당 팀 추천이 비어 보임).
- [ ] 녹화용 깨끗한 상태로 시작한다: 데모 이력을 한 번 지우고(**Load demo history** 의 확인 단계에서 삭제됨) 장면 2부터 새로 불러온다.
- [ ] 장면 6·7에 쓸 이슈를 미리 정해 두되, 패널을 미리 열어 두지 않는다(새 이슈 첫 열림 동작을 그대로 보이기 위해).
- [ ] Rovo 가 켜진 사이트인지 확인하고, 에이전트와 MCP 호출을 한 번 연습한다.
- [ ] 장면 9용 Windows PC 리포트(`Check-MyPC.ps1`) 또는 EDID hex 를 미리 뽑아 두고 일련번호 등 개인 식별 값이 없는지 확인한다.
- [ ] 알림, 북마크 바, 개인 이메일, 다른 탭이 화면에 나오지 않게 한다. 새 브라우저 프로필을 쓴다.

### 녹화 설정

- [ ] 해상도 1920×1080, 브라우저 확대 110~125%, 영어 UI, 30fps 이상.
- [ ] 마이크 테스트 후 나레이션은 따로 녹음해 합친다(실수 편집이 쉬움). 원어민이 아니면 자막을 함께 넣는다.
- [ ] 클릭 위치를 알 수 있게 커서 강조를 켠다.
- [ ] 로딩이 5초를 넘는 구간(데모 이력 불러오기 등)은 컷 편집한다.

### 편집·업로드

- [ ] 최종 길이가 **4:50 이하**다(5:00 미만 필수).
- [ ] "Simulated" 데이터임을 한 번 말했다.
- [ ] 보너스 대상 말(Teamwork Graph, Rovo, MCP)이 나레이션에 들어갔다.
- [ ] 영어 자막(SRT)을 올렸다.
- [ ] YouTube **공개(Public)** 로 올리고, 로그아웃한 브라우저에서 재생되는지 확인했다.
- [ ] 제출 양식의 영상 링크와 설명(영어)에 같은 URL을 넣었다. 마감은 2026-12-23 05:00 KST 이며 마감 뒤에는 수정할 수 없다.

## 열린 항목

- Rovo 에이전트 장면(장면 10)은 사이트의 Rovo 설정에 따라 쓰기 동작이 막힐 수 있습니다(`ROVO_WRITE_ENABLED=false` 이면 게이트 링크만 안내). 녹화 전에 실제 동작을 확인하고, 막히면 읽기 전용 흐름만 보여 줍니다.
- 장면별 시간은 연습 녹화 뒤 다듬습니다. 넘치면 장면 8·9를 먼저 줄입니다.
