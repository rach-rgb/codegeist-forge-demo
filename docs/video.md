# 데모 영상 시나리오

Codegeist 2026 제출용 데모 영상(YouTube 공개, 5분 미만, 영어 나레이션)의 시나리오입니다. 구현된 기능만 다루며, 화면 이름과 버튼 문구는 앱의 실제 영어 문구를 따릅니다. 앱 동작이 바뀌면 이 문서도 같이 고칩니다.

## 목표와 원칙

- 길이는 **4분 30초 목표, 4분 45초 상한**입니다. 5분을 넘으면 심사 대상에서 빠질 수 있으므로 여유를 둡니다.
- **핵심 서사**: "재현 레시피 없는 티켓 → 지원팀과 엔지니어의 왕복 → No Trouble Found(NTF)로 끝나는 비용"을 증거 기반 티켓으로 줄입니다. 첫 25초에 이 문제를 말하고, 마지막까지 "증거 → 맥락 확인 → 사람이 확정"으로 돌아옵니다.
- **핵심 구간 90초**는 분석 → 다음 단계(판정 게이트) → 티켓 발행입니다. 여기에 시간을 가장 많이 씁니다. 부가 기능(EDID 바이트 분해, 보고서 상세, 핀 점검 표)은 영상에서 줄이고 README에 남깁니다.
- 심사 항목(각 20%)을 한 번씩 분명히 보여 줍니다.
  - **기술 구현**: 입력 로그를 서버에서 분석하고, 입력이 바뀌면 결과가 달라지는 것(내 PC 보고서, 편집한 샘플)을 보여 줍니다. 장면 3의 실제 PC 보고서가 하드코딩 경로가 아님을 보이는 증거입니다.
  - **디자인**: 분석 요약, 연결 단계 그림, 다음 단계 탭, 이슈 패널을 깨끗한 화면으로 보여 줍니다.
  - **임팩트**: NTF 반품·재방문 비용과 중복 티켓이라는 실제 문제를 첫 30초에 말합니다.
  - **혁신성**: 분석 결과를 바로 티켓으로 만들지 않고 사람이 확인하는 판정 게이트, 근거 줄 검증(Guardrail)을 강조합니다.
  - **프레젠테이션**: 한 줄 문제 → 시연 → 한 줄 결론 순서로 구성하고, 화면 전환마다 자막을 둡니다.
- 보너스 카테고리: **Teamwork Graph**(다음 단계의 중복·원인·담당 팀·담당자 추천), **Rovo 에이전트**와 **MCP**(`rovo:agent`, `rovo:mcp`)를 각각 한 장면 이상 보여 줍니다.
- 샘플 로그는 가상(Simulated)이며 화면에도 그렇게 표시됩니다. 영상에서 한 번 말합니다. 실제 데이터는 "Check my PC" 보고서(내 PC, 내 모니터)로 보여 줍니다.
- 개발 용어(키, 규칙 id, JSON)는 화면에도 나레이션에도 넣지 않습니다. 화면에 보이는 규칙 번호는 그대로 둡니다.

## 시간 배분

| 장면 | 내용                              | 시간      | 누적 |
| ---- | --------------------------------- | --------- | ---- |
| 1    | 문제 (NTF)                        | 0:00–0:25 | 0:25 |
| 2    | 한 줄 소개와 준비된 데모 이력     | 0:25–0:45 | 0:45 |
| 3    | Check my PC: 내 PC 보고서         | 0:45–1:15 | 1:15 |
| 4    | 샘플 로그 분석                    | 1:15–1:50 | 1:50 |
| 5    | 다음 단계 (Teamwork Graph) — 핵심 | 1:50–2:40 | 2:40 |
| 6    | 티켓 발행과 Case Confirmation     | 2:40–3:10 | 3:10 |
| 7    | 이슈 패널, 원인 확정, Impact      | 3:10–3:45 | 3:45 |
| 8    | Rovo 에이전트와 MCP, 근거 줄 검증 | 3:45–4:20 | 4:20 |
| 9    | 마무리                            | 4:20–4:30 | 4:30 |

## 장면별 스크립트

### 장면 1. 문제 (0:00–0:25)

- 화면: 모호한 티켓 예시("screen flickers after sleep")와 댓글 왕복(로그 없음, EDID 없음, 케이블 정보 없음). 마지막에 "No Trouble Found" 자막.
- 나레이션:
  > "A customer says the screen flickers. Support has no log, no EDID, no cable information. Engineers ask back, the case bounces, and it often ends as No Trouble Found."

### 장면 2. 한 줄 소개와 준비된 데모 이력 (0:25–0:45)

- 화면: 앱 소개 그림(`docs/overview/overview.png`) 5초, 이어서 Jira 프로젝트 사이드바에서 **HDMI Log Analyzer** 클릭. 프로젝트 페이지 상단의 **Demo history** 안내를 보여 주되, **Load demo history**는 녹화 전에 이미 실행해 둡니다(실행·삭제 대기는 영상에 넣지 않음).
- 나레이션:
  > "HDMI Log Analyzer turns raw handshake logs and display data into an evidence-backed Jira ticket, checked against past cases before anything is written. For this demo, the project already holds simulated past tickets and known causes, assigned to real team members."

### 장면 3. Check my PC: 내 PC 보고서 (0:45–1:15)

- 화면: **Log input**의 **Check my PC** 탭에서 스크립트 내려받기와 실행 명령 안내를 보여 줌(**Is this command safe?** 문구도 잠깐). PowerShell 실행 후 클립보드에 복사된 보고서를 **Log**에 붙여 넣고 **Analyze**. PC 모델, GPU와 드라이버, 연결된 모니터 이름·현재 영상 모드와 EDID(일련번호 제거됨), 화면 확인 결과를 보여 줌.
- 이 보고서에는 연결 단계 대부분이 "not visible"로 표시됩니다(Windows가 기록하지 않음). 가짜 값으로 채우지 않는다는 점을 한 문장으로 강조합니다.
- 나레이션:
  > "This is my own PC and my own monitor. One command reads the model, the GPU driver and the display's EDID, with the serial number removed. Windows does not record link training or HDCP, so the app marks those steps as not visible instead of guessing."
- 참고: 데모 이력에 R9(PC 드라이버 복구) 사례가 추가됐습니다. 다만 내 PC 보고서는 Windows가 같은 드라이버 복구를 두 번 기록했을 때만 R9에 걸립니다. 걸리지 않으면 PC·모니터 정보와 화면 확인 결과만 나오므로, 이 장면은 분석 결과까지만 쓰고 장면 4로 넘어갑니다. R9 다음 단계까지 보이고 싶으면 **Try sample**의 `No picture after waking from sleep` 샘플을 씁니다.

### 장면 4. 샘플 로그 분석 (1:15–1:50)

- 화면: 프로젝트 페이지는 **Try sample** 탭이 먼저 열립니다. **Try sample** 탭에서 증상 `No picture on TV via soundbar after switching to 4K120`(또는 FRL 학습 실패 샘플)을 고르고 **Analyze**. **2. Analysis**의 요약(원인 후보와 할 일), 연결 단계 그림(HPD → EDID → Link → HDCP → Video)과 첫 실패 로그 줄을 보여 줌. **Show report**는 한 번만 눌러 **What the log shows**와 **How to reproduce**(5줄 재현 레시피)를 3~4초 훑음.
- 나레이션:
  > "Rules, not guesses. The result points to the step where it fails and the log line behind it, and every claim cites a line. Causes stay candidates. At the bottom, a five-line reproduction recipe the lab can follow."
- 이 장면에서 "Simulated"(가상 로그)임을 한 번 말합니다.

### 장면 5. 다음 단계 (1:50–2:40) — 핵심

- 화면: **3. Next step**의 **What to do** 탭: 검증된 수정안이 있으면 그것, 없으면 담당 안내. 이어서 **Decision** 선택지(`File a new ticket`, `Add evidence to an existing ticket`, 정보가 부족하면 `Collect more logs`, 이때는 모아야 할 것의 체크리스트가 나옴)를 짚음. **How we decided** 탭으로 전환해 로그 → 비슷한 티켓 → 알려진 원인 → 해결한 사람과 담당 팀으로 이어지는 그림과 근거 티켓 링크를 보여 줌. 열린 중복 티켓이 있는 로그면 `Add evidence` 선택지가 나타나는 것을 한 문장으로 언급.
- 나레이션:
  > "Before creating anything, the app asks Teamwork Graph: is this a duplicate, what fixed it last time, and who should own it? The answer comes with the tickets behind it, so the human can check. If Teamwork Graph is unavailable, it falls back to search. The app recommends. The human decides."
- 보너스 심사를 위해 **Teamwork Graph**라는 말을 두 번 이상 합니다.
- 녹화에 쓰는 로그는 판정 게이트에 중복·알려진 원인·담당 팀이 실제로 나오는 것으로 미리 골라 둡니다.

### 장면 6. 티켓 발행 (2:40–3:10)

- 화면: **File a new ticket** 선택 → **3. Ticket preview**(Summary, Priority, **Assignee**에 추천 담당자가 미리 선택됨, Labels, 티켓 본문에 들어갈 내용) → **Create Jira ticket**. 발행 직후 프로젝트 페이지 아래에 나타나는 **Case Confirmation** 카드(연결된 하드웨어 구성, 재현 레시피)를 보여 준 뒤, 생성된 이슈로 이동해 담당자와 본문(Description)을 보여 줌.
- 나레이션:
  > "The ticket arrives with its evidence, a priority, a recommended assignee and the five-line reproduction recipe, so support can hand it over without a round trip. The server analyzes the log again before writing, and a validator blocks claims that cite lines that do not exist."

### 장면 7. 이슈 패널, 원인 확정, Impact (3:10–3:45)

- 화면: 이슈 제목 옆 앱 메뉴에서 **HDMI Analysis** 클릭(새 이슈는 한 번 눌러야 열립니다). 저장된 분석과 **Decision record**를 훑고, **Reproduction outcome (verdict)** 버튼으로 재현 결과를 기록. 이어서 **Root cause**에서 알려진 원인을 고르거나 새로 만들고 수정안을 입력, **Fix verified: the symptom no longer reproduces**와 **Also move this ticket to Done**를 체크 → 저장. 원인 티켓의 패널에서 **Impact**(연결 티켓 수, 미해결·해결·검증된 수정, 영향 모델·펌웨어·고객사)를 3초 보여 줌.
- 나레이션:
  > "Back in the issue, the analysis lives next to the ticket. When engineers confirm a root cause, it links to a known cause with its fix, and the impact view shows how many tickets, models and firmware it touches. Next time a similar log arrives, the gate ranks that cause first."

### 장면 8. Rovo 에이전트와 MCP (3:45–4:20)

- 화면: Rovo 채팅에서 **HDMI Evidence Agent**를 열고 로그를 붙여 넣어 한 번 질문 → 분석과 관련 티켓, 추천 담당자 응답. 채팅에서의 쓰기는 기본으로 꺼져 있고(`ROVO_WRITE_ENABLED`), 켜면 사용자가 동의한 뒤 판정 게이트가 추천한 새 티켓 또는 근거 추가만 실행됩니다(정보 부족 판정에서는 쓰지 않음). 녹화에서 쓰기를 보이려면 먼저 켜고 다시 배포합니다. 이어서 IDE 등 외부 MCP 클라이언트에서 `analyze-hdmi-log`를 호출하는 화면을 5~8초 보여 줌. Rovo가 꺼진 사이트에서도 앱 단독으로 동작함을 언급.
- 나레이션:
  > "The same analysis and the same guardrails answer in Rovo chat, and through read-only MCP tools in an IDE. A claim that cites a missing log line, or says 'proves that', is blocked before it reaches Jira."
- 근거 줄 검증(차단 예시)은 화면의 버튼이 아니라 Rovo/MCP 응답으로 보여 줍니다. 녹화 전에 차단 문구가 응답에 실제로 나오는지 확인하고, 안 나오면 나레이션 한 문장으로만 처리합니다.

### 장면 9. 마무리 (4:20–4:30)

- 화면: 앱 이름과 설치 링크, 3클릭 테스트 경로(**HDMI Log Analyzer** → **Load demo history** → **Analyze**).
- 나레이션:
  > "No external servers, no hardware analyzer, no unverified guesses. Evidence first, human confirmed, built on Forge. Install it in three clicks."

## 데모 환경 준비

프로젝트 파일의 `skills/hdmi-demo-environment-setup/SKILL.md` 절차를 따릅니다(저장소에는 두지 않음). 요약:

- 사이트: `one-atlas-kjct.atlassian.net`. 녹화는 팀 관리 프로젝트 **DP**(Demo Project) 기준입니다. 기존 프로젝트 HT에는 사용자 계정에 이슈 삭제 권한이 없어 오래된 데모 티켓 21건이 남아 있습니다. HT에서는 **Load demo history**가 거부되므로 쓰지 않습니다.
- 팀 3개가 DP에 **기여하는 팀**으로 연결돼 있어야 담당 팀·담당자 추천이 나옵니다: Display Link Team(Ada Isadora, Max Taylor, Kevin Campbell), Display Firmware Team(Cassi Owens, Emma Paris, Ryan Lee), Source Platform Team(Jennifer Evans, Mitch Davis, Alana Grant).
- **Load demo history**를 한 번 실행해 과거 티켓 15건과 알려진 원인 10건을 만듭니다. 기대 결과: 해결된 티켓은 Done이고 팀원별로 배정되며, 열린 티켓이 중복 시연에 쓰입니다.
- 시드 이력에는 R9(PC 드라이버 복구) 사례가 포함돼 있어 `pc-driver-reset` 샘플도 다음 단계에 중복·원인이 나옵니다. 사이트의 데모 이력이 예전 것이면 **Load demo history**를 다시 실행합니다(이전 데모 티켓 삭제 권한이 필요하므로 새 프로젝트를 쓰는 편이 안전).

## 원본 영상 수집 계획

장면별로 필요한 원본(화면 녹화, 정지 화면, 소리)과 누가 얻는지를 정리합니다. **직접**은 Claude 세션이 내장 브라우저·저장소·Jira 연결로 얻을 수 있는 것, **사용자 조작**은 사용자의 PC나 계정에서 사람이 해야 하는 것입니다. 화면 동영상 녹화와 마이크 녹음은 Claude가 할 수 없으므로 모두 사용자 조작입니다.

| 장면 | 필요한 원본                                        | 직접                                                               | 사용자 조작                                              |
| ---- | -------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| 1    | 모호한 티켓과 댓글 왕복 화면, 제목 카드            | 가상 티켓 문구 작성, 정지 화면 제작                                | 영상 편집기에서 자막 배치                                |
| 2    | `overview.png`, 프로젝트 페이지 화면               | `docs/overview/overview.png` 사용, 데모 환경 상태 점검과 정지 화면 | 화면 녹화                                                |
| 3    | 내 PC·모니터 보고서와 분석 화면                    | 없음(내 PC에서만 가능)                                             | PowerShell 실행, 붙여넣기, 화면 녹화, 일련번호 가림 확인 |
| 4    | 샘플 분석 화면                                     | 샘플 선택과 분석 결과 정지 화면                                    | 화면 녹화                                                |
| 5    | Next step 두 탭, 중복·원인·담당 팀                 | 로그별로 중복·원인·담당 팀이 나오는지 사전 점검(정지 화면)         | 화면 녹화                                                |
| 6    | Ticket preview, 발행, Case Confirmation, 이슈 본문 | 사전 점검(스크린샷)                                                | 화면 녹화(실제 티켓 발행 포함)                           |
| 7    | 이슈 패널, 원인 확정, Impact                       | 사전 점검(스크린샷)                                                | 화면 녹화                                                |
| 8    | Rovo 채팅, 외부 MCP 클라이언트 호출                | 없음(사용자 로그인 세션 필요)                                      | `ROVO_WRITE_ENABLED` 설정, Rovo 채팅과 IDE 화면 녹화     |
| 9    | 설치 링크 카드                                     | 카드 이미지 제작                                                   | 편집                                                     |
| 전체 | 나레이션 음성, 자막                                | 영어 나레이션 문구 다듬기, 자막(SRT) 초안                          | 음성 녹음, YouTube 공개 업로드                           |

수집 순서:

1. **사이트 준비(직접·사용자)**: 최신 `main` 배포는 사용자 PC의 `forge` 로그인이 필요합니다. 이어서 DP 프로젝트에서 **Load demo history**를 실행하고 팀 연결을 확인합니다.
2. **사전 점검(직접)**: 장면 4~7에 쓸 로그로 한 번씩 진행해 화면과 문구가 이 문서와 맞는지 확인하고 정지 화면을 저장합니다. 맞지 않으면 문서를 고칩니다.
3. **본 녹화(사용자 조작)**: 장면 순서대로 녹화합니다. 내 PC 보고서(장면 3)와 Rovo·MCP(장면 8)는 사용자 계정이 필요합니다.
4. **편집(사용자 조작)**: 컷 편집, 나레이션 합성, 자막(SRT), 4분 45초 이하 확인, YouTube 공개 업로드.

## 녹화 체크리스트

### 사전 준비

- [ ] 최신 `main` 을 배포하고 `forge install --upgrade` 로 scope 를 반영했다. 사이트 만료일(2027-03-05) 전에 녹화한다.
- [ ] 위 "데모 환경 준비"를 마쳤다(DP 프로젝트, 팀 연결, 데모 이력).
- [ ] 장면 5에서 쓸 로그로 미리 분석해, 중복·알려진 원인·담당 팀·담당자가 실제로 나오는지 확인했다. 장면 6·7에 쓸 이슈를 정하고, 패널은 미리 열어 두지 않는다.
- [ ] 장면 3: Windows PC에서 **Check my PC** 보고서를 미리 한 번 실행해 두고, 모니터 이름 외에 개인 식별 값이 없는지 확인했다.
- [ ] 장면 8: `ROVO_WRITE_ENABLED` 상태(쓰기를 보일 때만 켬)를 확인했고, Rovo가 켜진 사이트인지, 에이전트와 MCP 호출이 실제로 되는지 한 번 연습했다. 쓰기 동작이 막히면(`ROVO_WRITE_ENABLED=false`) 읽기 전용 흐름만 보여 준다.
- [ ] 알림, 북마크 바, 개인 이메일, 다른 탭이 화면에 나오지 않게 한다. 새 브라우저 프로필을 쓴다.

### 녹화 설정

- [ ] 해상도 1920×1080, 브라우저 확대 110~125%, 영어 UI, 30fps 이상.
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

- Check my PC 보고서는 규칙에 맞지 않으면 새 티켓을 만들 수 없고 다음 단계가 비어 보일 수 있습니다. 이 영상에서는 장면 3을 분석 결과까지만 쓰고 티켓 발행은 샘플 로그로 보여 줍니다.
- 장면별 시간은 연습 녹화 뒤 다듬습니다. 넘치면 장면 7의 verdict와 장면 4의 보고서를 먼저 줄입니다.
