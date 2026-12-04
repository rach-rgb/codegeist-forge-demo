# 로그 분석

`src/analysis/` 의 순수 함수들입니다. 저장하지 않고, `@forge/api` 를 쓰지 않으며, LLM 도 부르지 않습니다. 진입점은 `analyzeLog(text)` (`src/analysis/index.js`) 입니다.

```
text ─ parseLog ─▶ { header, events, unknownLines }
                    ├─ evaluateRules ─▶ hits (우선순위 순)
                    └─ evaluateStages ─▶ stages, lastOk, firstFail, videoOn
                    ─▶ verdict
```

## 로그 형식 (`parser.js`)

```text
# source=Laptop-X14 gpu=iGPU fw=31.0.101
# sink=Monitor-M27Q fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="절전 복귀 후 1080p로 떨어짐"
09:14:02.120 SNK HPD state=HIGH
09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G
09:14:02.610 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT
09:14:03.210 SNK TMDS_FALLBACK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60
```

- `#` 머리줄: `key=value` 또는 `key="공백 있는 값"`. 기기 정보이며 `symptom` 은 티켓의 증상 절로 갑니다. 소스·싱크 줄에 같이 나오는 `fw`, `model` 은 `source_fw`, `sink_fw` 처럼 역할을 붙여 저장합니다.
- 이벤트 줄: `HH:MM:SS[.mmm] SRC|SNK EVENT key=value…`. SRC = 소스(PC·콘솔), SNK = 싱크(모니터·TV). 시각은 이미 한 기준으로 맞춰져 있다고 가정합니다(정렬기 없음).
- 인식하는 이벤트(`KNOWN_EVENTS`): `RESUME`, `HPD`, `EDID_READ`, `MODE_REQUEST`, `FRL_TRAIN`, `TMDS_FALLBACK`, `HDCP_AUTH`, `VIDEO`, `ERROR`.
- 형식에 맞지 않는 줄은 `unknownLines` 로 모읍니다(보류 안내에 씀). 입력은 앞 100,000자(`MAX_LOG_CHARS`)만 봅니다.
- 각 이벤트는 원본의 1부터 시작하는 줄 번호(`line`)와 원문(`raw`)을 가집니다. 근거 줄과 Validator 가 이 둘에 기댑니다.

## 단계 판정 (`stages.js`)

단계: `hpd` → `edid` → `link` (FRL/TMDS) → `hdcp` → `video`.

| 상태 | 뜻 |
| --- | --- |
| `ok` | 성공 |
| `degraded` | 성공했지만 낮은 품질 (예: FRL 실패 후 TMDS 폴백) |
| `fail` | 실패 |
| `skipped` | 로그에 없지만 다음 단계가 성공해 건너뛴 것으로 봄 (예: HDCP 없는 콘텐츠) |
| `missing` | 도달하지 못함 |

결과에 마지막 성공 단계(`lastOk`)와 첫 실패 단계(`firstFail`)가 붙습니다. HPD 스톰(R1)이면 HPD 단계를 `fail` 로 봅니다.

## 규칙 (`rules.js`)

> 인식 규칙은 아직 확정되지 않았습니다. 아래는 현재 코드에 들어 있는 임시 규칙입니다.

각 규칙의 `match(ctx)` 는 걸리면 근거 이벤트 배열, 아니면 `null` 을 돌려줍니다. 걸린 규칙은 제안 우선순위(`PRIORITY_ORDER`: Highest → Lowest) 순, 같으면 정의 순으로 정렬되고 첫 번째가 **1순위 규칙**입니다. 근거는 규칙당 최대 20줄입니다.

| ID | 조건 | 단계 | 제안 우선순위 |
| --- | --- | --- | --- |
| R1 HPD 스톰 | HPD 상태가 2초 안에 6번 이상 바뀜 | HPD | High |
| R2 EDID 읽기 실패 | EDID_READ 결과가 모두 OK 가 아님 | EDID | High |
| R3 FRL 실패 후 화면 없음 | FRL_TRAIN 실패 뒤 VIDEO ON 없음 | 링크 | Highest |
| R4 FRL 실패 후 TMDS 폴백 | FRL_TRAIN 실패 → TMDS_FALLBACK → VIDEO ON | 링크 | Medium |
| R5 HDCP 인증 실패 | HDCP_AUTH 결과가 OK 가 아님 | HDCP | High |
| R6 HPD 후 EDID 없음 | HPD HIGH 뒤 2초 안에 EDID_READ 없음 (R1 이면 제외) | EDID | Medium |

규칙마다 제목, 조건 설명, 원인 후보(`causes`), 재현 제안(`repro`)을 가집니다. 지금은 이 문구가 한국어로 규칙 안에 들어 있습니다(리팩터링 PR 에서 카탈로그로 분리 예정, [roadmap.md](roadmap.md)).

## verdict

| 값 | 조건 | 이후 |
| --- | --- | --- |
| `issue` | 규칙이 하나 이상 걸림 | 판정 게이트로 |
| `normal` | 규칙 없이 VIDEO ON 도달 | 티켓 불필요 |
| `unknown` | 규칙도 없고 VIDEO ON 도 없음 | 로그 부족 (보류) |
| `empty` | 인식한 이벤트가 없음 | 형식 확인 안내 |

## 티켓 초안 (`ticket.js`)

- 요약: `[HDMI] <단계 이름>: <1순위 규칙 제목> (<포트>, <요청 모드 약칭>)`, 255자까지. 화면에서 고칠 수 있음.
  - 이 접두어(`[HDMI] <단계>: <규칙 제목>`)는 중복 찾기(`duplicatePrefix`)와 데모 이력 요약에서도 씁니다. 단계 이름이나 규칙 제목을 바꾸면 기존 티켓과 매칭이 끊깁니다.
- 우선순위: 1순위 규칙 제안값. 프로젝트에 없는 값이면 빼고 경고.
- 라벨: `hdmi`, `display-evidence`, `stage-<1순위 단계>`, 걸린 규칙마다 `rule-<id 소문자>`. JQL 폴백과 해결 이력이 이 라벨로 찾습니다.
- 이슈 유형: Bug → Task (한국어 이름 `버그`·`작업` 포함) → 하위 작업이 아닌 첫 유형 (`pickIssueType`, `services/jira.js`).
- 설명(ADF): 증상, 단계 진행, 원인 후보와 근거 줄, 환경, 재현 제안.
- `buildEvidenceComment` (근거 추가 코멘트, 재현 횟수 포함)와 `buildOutcomeComment` (재현 결과 코멘트)도 여기 있습니다.

## Validator (`validator.js`)

Jira 에 쓰기 직전(`createTicket`, `addEvidence`)에만 돌립니다. 근거마다 줄 번호가 로그 범위 안에 있고 그 줄의 내용(trim)이 `raw` 와 같은지 확인하고, 아니면 그 근거를 뺍니다. 근거가 하나도 남지 않은 규칙은 결과에서 빠집니다. 뺀 개수는 경고로 화면에 보여 줍니다.

지금은 미리보기(`analyzeLog`, `getDecision`)에서는 Validator 를 거치지 않습니다. 모든 경로에서 돌리고 근거마다 `verified` 를 남기는 변경이 리팩터링 PR 에 들어갈 예정입니다.

## 샘플 (`src/samples/`)

모두 가상(Simulated) 로그입니다: `frl-fallback` (기본 데모, R4), `frl-black` (R3), `edid-fail` (R2), `hpd-storm` (R1), `normal` (대조군).
