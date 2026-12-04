# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

HDMI Display Evidence Agent: an Atlassian Forge app (Jira project page + issue panel, UI Kit) for Codegeist 2026 that analyzes HDMI connection logs and turns them into Jira tickets through a human-confirmed decision gate. Design documents: [docs/README.md](docs/README.md).

## Repository layout

- `manifest.yml` — Forge modules (`jira:projectPage`, `jira:issuePanel`), one resolver function, scopes.
- `src/index.js` → `src/resolvers/` — `index.js` registers invoke names, `handlers.js` holds resolvers. The only layer that reads Forge `context`.
- `src/analysis/` — pure log analysis: parser, stages, rules, ticket draft (ADF), validator.
- `src/gate/` — pure decision-gate logic: recommendation, resolved history, verdict records.
- `src/services/` — external calls: Jira REST (`jira.js`), Teamwork Graph (`teamworkGraph.js`), judge provider hook (`judge.js`, `jev.js`).
- `src/demo/` — demo history seed data (`history.json`), pure conversion (`seed.js`), Jira writes (`loader.js`).
- `src/samples/` — built-in Simulated sample logs.
- `src/frontend/` — UI Kit screens: `page.jsx` (project page), `index.jsx` (issue panel), shared components.
- `test/` — Jest tests, one file per area; `test/forgeApiMock.js` mocks `@forge/api`.
- `docs/` — design documents (Korean).

## Coding rules

- Place `import` statements at the top of the file, ordered: external packages (`@forge/*`, `react`), then internal modules.
- Do not keep legacy code alive with conditional branches or re-exports; migrate callers and remove the old path. Exception: stored issue-property formats carry a `version` field, and readers keep accepting versions already saved on sites.
- Do not add shallow abstractions in anticipation of future extension.
- Declare constants (limits, thresholds, property keys) at the top of the file and export them when tests or other modules need them.
- Define each magic string (decision keys, outcomes, property keys, label prefixes, priority order, stage and rule ids) in exactly one place and import it everywhere else.
- Split files by responsibility. Pure logic goes in `analysis/` or `gate/` with no `@forge/api` or I/O; anything touching `@forge/api` goes in `services/` (or `demo/loader.js`); resolvers only orchestrate.
- Read project, issue, user and cloud ids from the Forge `context`, never from the payload. Write resolvers re-analyze the log on the server instead of trusting analysis sent by the UI.
- Resolvers and services return `{ error: '<human-readable message>' }` instead of throwing, and partial failures as `warnings: string[]`. Log fallbacks with `console.warn('[resolverName] …')` so they show in `forge logs`.
- Use `route` template literals for Jira REST paths and the existing `jqlValue` helper for JQL values.
- UI Kit components only (`@forge/react`, `render: native`). Keep state and invoke logic out of render components; consider splitting a component past ~150 lines.
- Refactors keep behavior unchanged: update tests to mirror moved code, fix path mentions in `docs/` and `README.md`, then run lint and tests.

## Testing & formatting

- Tests: `npm test` (Jest, Babel config inline in `package.json`; do not add a root Babel config file, it can affect Forge bundling).
- Lint: `npm run lint` (ESLint 9 flat config; stay on 9 because `eslint-plugin-react` does not support 10). `npm run lint:fix` to fix.
- CI runs `npm ci`, `npm run lint`, `npm test` on every PR; both must pass.
- Test pure modules directly. For services and resolvers, `jest.mock('@forge/api', () => require('./forgeApiMock'))` and assert on `mocks.requestJira` / `mocks.requestTeamworkGraph` / `mocks.fetch`.
- `forge` CLI commands (deploy, install, tunnel, logs) need the user's Atlassian login and run on the user's PC in PowerShell, not in a cloud session. See [docs/deployment.md](docs/deployment.md).
