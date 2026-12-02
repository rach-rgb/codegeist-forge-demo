# Codegeist Forge Demo

Atlassian Forge 기반 생산성 향상 도구(Codegeist 출품용)의 앱 뼈대입니다.

현재 데모는 아래 세 가지 연결을 보여줍니다. 아이디어가 정해지기 전이라 모두 **범용 데모**입니다.

| 연결 | 어디서 보이나 | 구현 |
| --- | --- | --- |
| Jira | 이슈 오른쪽 패널 | 현재 이슈의 요약, 상태, 담당자, 댓글 수 (`read:jira-work`) |
| Confluence | 이슈 패널의 "관련 Confluence 페이지" | 이슈 요약으로 CQL 검색, 결과가 없으면 최근 수정 페이지 표시 (`search:confluence`) |
| Teamwork Graph (Preview) | 이슈 패널의 "Teamwork Graph: 내 담당 업무" | 큐레이티드 쿼리 `atlassianUserAssignedJiraWorkItems` (`read:graph:user:atlassian`, `read:graph:issue:jira`) |
| Rovo | Rovo 채팅의 **Work Context Assistant** 에이전트 | action `get-issue-context`, `search-confluence` |

> ⚠️ 모듈 선택은 아직 확정되지 않아 issue panel로 **가정**했습니다. 다른 모듈(예: Confluence macro, Jira project page)로 바꾸려면 `manifest.yml`의 `modules` 항목만 교체하면 됩니다.

## 구조

```
manifest.yml                 Forge 앱 정의 (모듈, 함수, 리소스, 권한)
src/index.js                 Forge function 진입점 (resolver + Rovo action 핸들러)
src/resolvers/               이슈 패널용 resolver
src/rovo/actions.js          Rovo action 핸들러 (payload, context)
src/services/jira.js         Jira REST 호출
src/services/confluence.js   Confluence CQL 검색
src/services/teamworkGraph.js  Teamwork Graph GraphQL 호출
src/frontend/index.jsx       UI Kit 프런트엔드 (@forge/react)
test/                        Jest 단위 테스트 (@forge/api 목: test/forgeApiMock.js)
```

- 모든 API 호출은 `api.asUser()`로 **사용자 권한**으로 실행됩니다. Teamwork Graph는 asApp 호출을 지원하지 않습니다.
- 런타임: `nodejs22.x`

### 연결별 주의사항

- **Confluence**: Jira 앱에서 Confluence API를 부르려면 같은 사이트의 **Confluence에도 앱을 설치**해야 합니다 (`app.compatibility`에서 Confluence는 선택 항목).
- **Teamwork Graph**: Preview 기능이라 스키마가 바뀔 수 있습니다(최소 1개월 사전 공지). 새 앱은 raw `cypherQuery`를 쓸 수 없고 큐레이티드 쿼리나 등록된(persisted) Cypher 쿼리만 쓸 수 있습니다. scope가 빠지면 오류 없이 **빈 결과**가 옵니다. `read:graph:*` scope가 있는 앱은 **조직 관리자**만 설치할 수 있습니다. 큐레이티드 쿼리는 한 번에 최대 25개입니다.
- **Rovo**: 사이트에서 Rovo가 활성화되어 있어야 합니다. action 입력값은 LLM이 채우므로 권한 판단에 쓰지 않습니다. 자동화 규칙에서 호출된 에이전트는 GET 외 action(CREATE/UPDATE/DELETE/TRIGGER)을 실행하지 않습니다.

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
   # Confluence 검색을 쓰려면 Confluence 에도 설치
   forge install --product confluence --site <your-site>.atlassian.net
   # scope 가 바뀐 뒤 기존 설치 업그레이드 (재동의 필요)
   forge install --upgrade --product jira --site <your-site>.atlassian.net
   ```

6. Jira 이슈를 열면 오른쪽 패널에서 **Codegeist Forge Demo**를 볼 수 있습니다. Rovo 채팅의 에이전트 목록에서 **Work Context Assistant**를 고를 수 있습니다.

개발 중에는 `forge tunnel`을 실행하면 다시 배포하지 않고도 코드 변경을 바로 확인할 수 있습니다.
