# Codegeist Forge Demo

Atlassian Forge 기반 생산성 향상 도구(Codegeist 출품용)의 앱 뼈대입니다.

현재는 **Jira issue panel** 모듈로 시작합니다. 이슈 화면 오른쪽 패널에 현재 이슈의 요약, 상태, 담당자, 댓글 수를 보여줍니다.

> ⚠️ 모듈 선택은 아직 확정되지 않아 issue panel로 **가정**했습니다. 다른 모듈(예: Confluence macro, Jira project page)로 바꾸려면 `manifest.yml`의 `modules` 항목만 교체하면 됩니다.

## 구조

```
manifest.yml               Forge 앱 정의 (모듈, 함수, 리소스, 권한)
src/index.js               Forge function 진입점 (handler)
src/resolvers/index.js     resolver 등록
src/resolvers/handlers.js  resolver 로직 (Jira REST API 호출)
src/frontend/index.jsx     UI Kit 프런트엔드 (@forge/react)
test/                      Jest 단위 테스트
eslint.config.js           ESLint 설정 (flat config)
```

- 프런트엔드는 `@forge/bridge`의 `invoke('getIssueSummary')`로 백엔드 resolver를 호출합니다.
- resolver는 `api.asUser().requestJira(...)`로 사용자의 권한으로 Jira API를 호출합니다.
- 권한 scope: `read:jira-work`
- 런타임: `nodejs22.x`

## 개발 환경

- Node.js 22 이상
- Forge CLI: `npm install -g @forge/cli`

```bash
npm install
npm run lint   # ESLint
npm test       # Jest
```

## 배포 (직접 실행 필요)

아래 명령은 Atlassian 계정 인증이 필요하므로 **본인 터미널에서 직접 실행**해야 합니다.

1. **로그인**
   ```bash
   forge login
   ```
   Atlassian API 토큰이 필요합니다: https://id.atlassian.com/manage/api-tokens

2. **앱 등록** (최초 1회)
   ```bash
   forge register
   ```
   `manifest.yml`의 `app.id` 자리표시자(`00000000-...`)가 실제 앱 ID로 바뀝니다. 바뀐 `manifest.yml`은 커밋해 두세요.

3. **매니페스트 검사**
   ```bash
   forge lint
   ```

4. **배포**
   ```bash
   forge deploy
   ```

5. **사이트에 설치** (최초 1회, 권한 scope를 바꾼 경우 `--upgrade`로 재설치)
   ```bash
   forge install --product jira --site <your-site>.atlassian.net
   ```

6. Jira 이슈를 열면 오른쪽 패널에서 **Codegeist Forge Demo**를 볼 수 있습니다.

개발 중에는 `forge tunnel`을 실행하면 다시 배포하지 않고도 코드 변경을 바로 확인할 수 있습니다.
