# 데모 이력

빈 Jira 사이트에서도 판정 게이트의 중복 후보·해결 이력·담당 팀이 보이도록, 프로젝트 페이지 맨 위 **데모 이력 불러오기** 가 가상 과거 티켓(Simulated) 11건을 만듭니다. 심사위원 사이트에서도 버튼 하나로 재현되는 것이 목적입니다.

코드: 데이터 `src/demo/history.json`, 순수 변환 `src/demo/seed.js`, Jira 쓰기 `src/demo/loader.js`, 화면 `src/frontend/DemoHistory.jsx`, 리졸버 `loadDemoHistory`.

## 데이터 (`history.json`)

- `teams`: `link` (Display Link Team, 이름 매칭 `link|링크`, 단계 `link`·`hdcp`), `firmware` (Display Firmware Team, `firm|펌웨어`, 단계 `edid`·`hpd`).
- `items` 11건 (`seed-01`…`seed-11`): 링크(FRL) 5건(해결 4, 열림 1), EDID 3건, HPD 2건, HDCP 1건. 항목마다 규칙 ID, 요약 꼬리(포트·모드), 해결 여부, 증상, 원인, 조치, `relates`.
- 기본 데모 샘플(`frl-fallback`, R4)은 열린 이력 티켓과 중복으로 잡혀 "근거 추가" 가 추천되고, 해결 이력에 "펌웨어 1.09 로 해결" 같은 조치가 보이도록 짜여 있습니다.

## 만드는 방식

- 요약·라벨은 앱이 만드는 티켓과 같은 형식(`[HDMI] <단계>: <규칙 제목> (…)`, `stage-`·`rule-` 라벨)이라 게이트 조회에 그대로 걸립니다. 추가로 `hdmi-demo-seed` 와 `seed-XX` 라벨을 붙입니다.
- 이미 있는 `seed-XX` 는 건너뛰므로 여러 번 눌러도 중복되지 않습니다. 리졸버 시간 제한에 걸려 끊기면 다시 눌러 이어서 만듭니다.
- 생성은 4건씩 병렬(`CONCURRENCY`). 해결된 항목은 원인·조치 코멘트를 달고, 다 만든 뒤 **한 건씩 차례로** 완료 전환합니다. 동시에 전환하면 Jira 가 클러스터 잠금 오류를 내는 것을 실제 사이트에서 확인했고, 실패하면 한 번 재시도, 남은 것은 다음 클릭 때 다시 시도합니다.
- `relates` 항목끼리 Relates 링크를 겁니다.
- 담당자(`planAssignees`): TWG 로 프로젝트에 연결된 팀 중 이름이 매칭되는 팀의 팀원에게 단계별로 돌아가며 맡깁니다. 팀원이 없으면 누른 사람에게 맡깁니다.
- 프로젝트가 라벨을 지원하지 않으면 만들지 않습니다(게이트 조회가 라벨에 기댐).
- 기존 scope(`write:jira-work`)만 씁니다. 지우려면 JQL `labels = hdmi-demo-seed` 로 찾아 삭제합니다.

## 앱이 만들 수 없는 것 (사이트에서 직접 준비)

1. **테스트 계정**: admin.atlassian.com 에서 `아이디+link@gmail.com` 같은 `+` 별칭으로 초대하면 한 받은편지함으로 옵니다.
2. **팀**: Atlassian Home → Teams 에서 `Display Link Team`, `Display Firmware Team` 을 만들고 팀원을 넣은 뒤 프로젝트에 **기여하는 팀**으로 연결합니다. 팀 연결 **뒤에** 데모 이력을 불러와야 팀원에게 나눠 맡깁니다. 팀 링크는 그 팀의 팀원 계정으로만 할 수 있습니다.
3. **Confluence 진단 가이드 (선택)**: 영상·TWG 탐색 시연용. 앱은 지금 Confluence 를 읽지 않습니다.

심사위원 사이트에는 다른 팀원이 없어 담당자는 심사위원 본인이 됩니다. 새로 만든 이슈가 Teamwork Graph 에 바로 반영되는지는 확인하지 않았습니다(해결 이력은 JQL 이라 바로 보임).

## 주의

중복 매칭이 요약 접두어에 기대므로, 단계 이름이나 규칙 제목(언어 포함)을 바꾸면 이미 만든 데모 이력과 매칭이 끊깁니다. 이때는 기존 이력을 지우고 다시 불러와야 합니다. 리팩터링 PR 은 요약에 바뀌지 않는 규칙 ID 를 넣는 방식으로 이 문제를 다룹니다([roadmap.md](roadmap.md)).
