# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

## Project

HDMI Display Evidence Agent: an Atlassian Forge app for Codegeist 2026 (submission deadline 2026-12-23 05:00 KST). A Jira project page takes an HDMI connection log, finds the failing stage (HPD → EDID → link → HDCP → VIDEO) with deterministic rules, and runs a **decision gate** that combines rule-based recommendation, team context from Teamwork Graph (JQL fallback), resolved history, and an optional Jev judge. Only after a person confirms does it create a ticket, add evidence to an existing one, or hold. A Jira issue panel shows the stored analysis and records reproduction outcomes.

Architecture, resolvers, storage and scopes: [docs/architecture.md](docs/architecture.md). Log format, stages, rules R1–R6, ticket draft, Validator: [docs/analysis.md](docs/analysis.md). Decision gate, Teamwork Graph, Jev: [docs/decision-gate.md](docs/decision-gate.md). Demo history seeding: [docs/demo-history.md](docs/demo-history.md). Deploy steps and site status: [docs/deployment.md](docs/deployment.md). Refactor in flight and open work: [docs/roadmap.md](docs/roadmap.md). Index: [docs/README.md](docs/README.md). User-facing overview: [README.md](README.md). Record new design decisions in `docs/` before building on them.

## Hard rules

- Analysis is deterministic and LLM-free. `src/analysis/` and `src/gate/` stay pure: no `@forge/api`, no I/O, no `Date.now()` hidden in logic that tests depend on (pass timestamps in).
- Nothing is written to Jira without a person pressing the button. `analyzeLog` and `getDecision` are read-only.
- Write resolvers (`createTicket`, `addEvidence`) never trust analysis sent by the UI: re-analyze the raw log on the server and run the Validator before writing. From the UI accept only summary, priority, target issue key (same project only) and gate info that goes through `sanitizeGateInput`.
- Read project, issue, user and cloud ids from the Forge `context`, never from the payload.
- All Jira and Teamwork Graph calls run as the user (`api.asUser()`).
- Storage is Jira standard fields plus issue properties `hdmi-analysis` and `hdmi-verdict` only. No custom fields, no Forge storage. Keep every property value under 32 KB (cap lists and the stored log).
- No egress by default. Adding a scope or an `external.fetch` entry is a major version upgrade (re-consent on every site) and egress loses Runs on Atlassian eligibility: ask the user before changing `permissions` in `manifest.yml`.
- Jev receives only the analysis summary (stages, rules, evidence lines, candidate keys and summaries, team names). Never send the raw log, people's names or accountIds.
- Teamwork Graph is a Preview API: curated queries only (no raw cypher), `first ≤ 25`, and keep query names and fields in `src/services/teamworkGraph.js` only. Call it from resolvers, not from Rovo actions. Missing scopes return empty results, so every TWG path needs the JQL fallback.
- Duplicate matching and demo history rely on the ticket summary prefix and the `stage-*` / `rule-*` labels. Changing stage names, rule titles, or label formats breaks matching with existing tickets: call it out and plan demo-history regeneration.
- Demo data is Simulated. Never commit real device logs, customer data, API keys, or `.env`.

## Running Forge commands

- `forge login/lint/deploy/install/tunnel/logs/variables` need the user's Atlassian login, so they cannot run in a cloud session. They run on the user's Windows PC (via Remote Control), and only after the user approves.
- Run forge in **PowerShell only**. Forge CLI 16 in Git Bash wipes the saved login.
- Scope or egress changes need `--approve MAJOR_VERSION_RULE` and `forge install --upgrade` on each site.

## Language

- The user communicates in Korean. Reply in Korean.
- UI text, ticket content written to Jira, and the submission description are English-first, because judges read them. Currently most strings are Korean; the i18n catalog from the in-progress refactor PR (`src/i18n/{en,ko}.js`) is the place for them once merged. Add new user-facing strings to the catalog, not inline.
- Documents in `docs/` are written in Korean. Code comments are Korean (existing convention).
- Commit messages are English. Pull request titles and descriptions are Korean.

## Repository layout

- `manifest.yml` — modules (`jira:projectPage`, `jira:issuePanel`), one resolver function, scopes, commented-out Jev egress.
- `src/index.js` → `src/resolvers/` — `index.js` registers invoke names, `handlers.js` holds resolvers. The only layer that reads Forge `context`.
- `src/analysis/` — pure: `parser`, `stages`, `rules`, `ticket` (draft + ADF), `validator`, `index` (`analyzeLog`).
- `src/gate/` — pure: `recommend` (rule recommendation, duplicate matching, Jev merge), `history`, `verdict`.
- `src/services/` — external calls: `jira.js` (REST v3), `teamworkGraph.js`, `judge.js` (provider hook), `jev.js` (Jev client).
- `src/demo/` — `history.json` (seed data), `seed.js` (pure), `loader.js` (Jira writes).
- `src/samples/` — built-in Simulated logs. `src/frontend/` — UI Kit screens (`page.jsx`, `index.jsx` panel, shared `AnalysisView`, `DecisionGate`, `DemoHistory`).
- `test/` — Jest tests, one file per area; mock `@forge/api` with `test/forgeApiMock.js`.
- `docs/` — design documents.
- The refactor PR in progress (gate extraction, i18n, timeline v2) adds `src/gate/runGate.js`, `src/i18n/`, and v2 stored analysis with timeline. See [docs/roadmap.md](docs/roadmap.md) and follow that layout once merged.

## Coding rules

- Place `import` statements at the top of the file, ordered: external packages (`@forge/*`, `react`), then internal modules.
- Do not keep legacy code alive with conditional branches or re-exports; migrate callers and remove the old path. Exception: stored issue-property formats are versioned (`version` field) and readers must keep accepting older versions already saved on sites.
- Do not add shallow abstractions in anticipation of future extension.
- Declare constants (limits, thresholds, property keys) at the top of the file and export them when tests or other modules need them.
- Define each magic string in exactly one place and import it everywhere else: decision keys (`DECISIONS`), outcomes (`OUTCOMES`), property keys, label prefixes, priority order, stage ids, rule ids. Do not retype the literal.
- Split files by responsibility. Pure logic goes in `analysis/` or `gate/`; anything touching `@forge/api` goes in `services/` (or `demo/loader.js`); resolvers only orchestrate.
- Resolvers and services return `{ error: '<human-readable message>' }` instead of throwing, and partial failures as `warnings: string[]`. Log fallbacks with `console.warn('[resolverName] …')` so they show in `forge logs`.
- Use `route` template literals for every Jira REST path; quote JQL values through the existing `jqlValue` helper.
- UI Kit components only (`@forge/react`, `render: native`), no custom UI or raw HTML. Keep state and invoke logic out of render components; consider splitting a component past ~150 lines.
- Refactors keep behavior unchanged: update tests to mirror moved code, fix path mentions in `docs/` and `README.md`, then run lint and tests.

## Testing & formatting

- Tests: `npm test` (Jest, Babel config inline in `package.json`; do not add a root Babel config file, it can affect Forge bundling).
- Lint: `npm run lint` (ESLint 9 flat config; stay on 9 because `eslint-plugin-react` does not support 10). `npm run lint:fix` to fix.
- CI runs `npm ci`, `npm run lint`, `npm test` on every PR. Both must pass before pushing.
- Test pure modules directly. For services and resolvers, `jest.mock('@forge/api', () => require('./forgeApiMock'))` and assert on `mocks.requestJira` / `mocks.requestTeamworkGraph` / `mocks.fetch`.
- UI and real-site behavior (Teamwork Graph fields, transitions, team links) can only be checked on a deployed site; say so when a change is unverified there.
