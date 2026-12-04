# 설계 문서 색인

HDMI Display Evidence Agent (Codegeist 2026 출품용 Forge 앱)의 설계 문서입니다. 기준은 `main` (PR #4 병합, 69f4c1e) 입니다. 사용자용 설명과 사용법은 저장소 루트 [README.md](../README.md) 에 있습니다.

| 문서 | 내용 |
| --- | --- |
| [architecture.md](architecture.md) | 모듈, 리졸버, 데이터 흐름, 저장 방식, scope, 폴더 구조와 레이어 규칙 |
| [analysis.md](analysis.md) | 로그 형식, 파서, 단계 판정, 규칙 R1~R6, 티켓 초안, Validator |
| [decision-gate.md](decision-gate.md) | 판정 게이트: 규칙 추천, Teamwork Graph·JQL 맥락, 해결 이력, Jev, 판정 기록 |
| [demo-history.md](demo-history.md) | 데모 이력 불러오기(가상 과거 티켓)와 데모 사이트 준비 |
| [deployment.md](deployment.md) | 개발·테스트·배포 절차, Forge CLI 주의점, 현재 배포 현황 |
| [roadmap.md](roadmap.md) | 진행 중인 리팩터링(PR #5)과 남은 일, 제출 요건 |

새 설계 결정은 코드보다 먼저 이 폴더에 적습니다. 코드를 옮기거나 이름을 바꾸면 문서의 경로도 같이 고칩니다.
