# 개발과 배포

## 로컬 개발 (클라우드 세션 포함 어디서나)

- Node.js 22 이상
- `npm install`
- `npm run lint` (ESLint), `npm test` (Jest). CI 가 PR 마다 같은 두 명령을 돌립니다.
- `npm run lint:fix` 로 자동 수정

## Forge CLI 가 필요한 작업 (사용자 PC 에서만)

`forge login`, `forge lint`, `forge deploy`, `forge install`, `forge tunnel`, `forge variables set`, `forge logs` 는 사용자의 Atlassian 로그인이 필요합니다. 클라우드 세션에서는 실행할 수 없고, 사용자의 Windows PC 에 있는 로컬 클론에서 실행합니다 (Claude 는 Remote Control 로 요청).

- **forge 명령은 PowerShell 에서만 실행합니다.** Forge CLI 16 을 Git Bash 에서 실행하면 저장된 로그인 파일이 지워져 "Not logged in" 이 됩니다.
- 사용자 PC 의 Claude Code 에는 Atlassian Forge Skills 플러그인이 설치되어 있습니다.
- 배포·설치·업그레이드는 사이트 상태를 바꾸므로 사용자 승인 뒤에만 합니다.

```powershell
forge lint
forge deploy
# 최초 설치
forge install --product jira --site <site>.atlassian.net
# 기존 설치 업그레이드
forge install --upgrade --product jira --site <site>.atlassian.net
```

### scope·egress 가 바뀔 때

scope 나 egress 를 추가·변경하면 메이저 버전 업그레이드가 됩니다. 이때 명령에 `--approve MAJOR_VERSION_RULE` 을 붙여야 진행되고(PR #1 배포 때 확인), 설치 사이트에서 `forge install --upgrade` 로 재동의해야 합니다. Teamwork Graph 는 조직 관리자 설치가 필요할 수 있습니다.

### 디버깅

- `forge tunnel`: 재배포 없이 코드 변경 확인
- `forge logs`: 리졸버의 `console.warn` 이 남습니다(TWG·JQL 폴백·Jev 실패를 여기 기록)

## 현재 배포 현황 (2026-12-03 기준)

- 앱 ID: `manifest.yml` 의 `app.id` (Developer Space attl-demo)
- development 환경을 데모 사이트 Jira 프로젝트 NQ2026 에 설치, PR #4 코드(5.3.0)까지 실 사이트에서 확인
- 데모 사이트에는 Display Link Team, Display Firmware Team 이 프로젝트에 연결되어 있고 데모 이력 NQ2026-5~15 가 있습니다

## 제출 요건 (Codegeist 2026)

- 마감: 2026-12-23 05:00 KST
- 설치 링크(배포된 production 환경 기준), 5분 미만 YouTube 데모 영상, 영어 설명
- 심사위원이 보는 화면과 설명은 영어여야 합니다
