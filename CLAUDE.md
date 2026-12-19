# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

HDMI Display Evidence Agent: an Atlassian Forge app (Jira project page + issue panel, UI Kit) for Codegeist 2026 that analyzes HDMI connection logs and turns them into Jira tickets through a human-confirmed decision gate. Design documents: [docs/README.md](docs/README.md).

## Repository layout

- `manifest.yml` — Forge modules (`jira:projectPage`, `jira:issuePanel`, `rovo:agent`, `rovo:mcp`, three `action`s), the screen resolver function plus one function per Rovo action, scopes.
- `src/index.js` → `src/resolvers/` — `index.js` registers invoke names, `handlers.js` holds resolvers. The only layer that reads Forge `context` for the screens.
- `src/rovo/` — Rovo action entry points: `actions.js` (picks and checks the input, calls `flows/`; the pure response shape lives in `core/analysis/solution.js`). Exposed to external clients through `rovo:mcp` (read-only actions only).
- `src/core/` — pure functions only (no `@forge/api`, no I/O). `constant/` holds values shared by more than one file (demo and case ticket labels, verdict values, invoke names, stage ids, rule ids, log event names, gate decision keys, outcome keys, HDMI limits, input length limits, adapter kinds, header labels). `analysis/`: parser, stages, rules, timeline, ticket draft and evidence comment (ADF builders in `adf.js`), validator, EDID decoding (`edid.js`), bandwidth and repro recipe (`bandwidthMatrix.js`), topology and pin checks (`signalTelemetry.js`), hypotheses and causal checks, `solution.js` (Rovo/MCP response shape: diagnosis, guardrails, playbook, next tool); `analyzeAndValidate` is the entry point for every resolver and action, and `enriched.js` (`deriveEnrichedAnalysis`) gathers the extra diagnostics that the screen, ticket text and Rovo responses share. `gate/`: `recommend`, `history`, `verdict`, `knowledge` (root cause records and known causes; design in `docs/knowledge-graph.md`), `guide` (plain-language advice for the Decision Gate's "What to do" tab), `gateFlow` (the five-step picture and captions of the "How we decided" tab).
- `src/flows/` — one business task each, built by calling `services/`: `runGate.js` (decision gate), `tickets.js` (new ticket, add evidence), `record.js` (verdict property read/write), `issueLog.js` (finds a log or EDID pasted in an issue's description or comments) and `knowledge.js` (known cause list, root cause confirmation, known causes for the gate). They take plain values, never the Forge context, so resolvers and Rovo actions share them.
- `src/services/` — external calls: Jira REST (`jira.js`), Teamwork Graph (`teamworkGraph.js`).
- `src/demo/` — the demo-history feature as one unit: seed data (`history.json`), pure conversion (`seed.js`), Jira writes (`loader.js`), demo ticket count and delete (`reset.js`).
- `src/data/` — static input values: `samples.js` (built-in Simulated sample logs).
- `src/frontend/` — UI Kit screens (`constant/` holds UI color mappings): `ProjectPage.jsx` (`jira:projectPage`), `IssuePanel.jsx` (`jira:issuePanel`), shared components.
- `test/` — Jest tests, one file per area; `test/forgeApiMock.js` mocks `@forge/api`.
- `tools/collect-windows/` — standalone PowerShell script that captures real HDMI evidence on Windows (raw files plus manifest, personal data scrubbed). Not part of the Forge bundle.
- `tools/pc-report/` — standalone PowerShell script (`Check-MyPC.ps1`) that reads the PC and display specs, EDID and recent display events, and copies a report in the app's log format (`# capture=pc-windows`) for **Check my PC**. The project page links to it and shows the run command. Not part of the Forge bundle.
- `docs/` — design documents (Korean).

## Coding rules

- Place `import` statements at the top of the file, ordered: external packages (`@forge/*`, `react`), then internal modules.
- Do not keep legacy code alive with conditional branches or re-exports; migrate callers and remove the old path. Exception: stored issue-property formats carry a `version` field, and readers keep accepting versions already saved on sites.
- Do not add shallow abstractions in anticipation of future extension.
- Declare constants (limits, thresholds, property keys) at the top of the file. A value used by more than one file goes in `core/constant/` (or `frontend/constant/` for UI colors) and is imported, not redeclared.
- Define each magic string (decision keys, outcomes, property keys, label prefixes, priority order, stage and rule ids) in exactly one place and import it everywhere else.
- Do not expose development terms in the UI: no ids, keys, resolver or rule key names, code identifiers, JSON or query syntax, or internal mechanics (how data is stored or looked up) in user-visible text. Use plain product wording, keep labels short, and leave out explanations a user does not need to act.
- The app is English-only: write user-facing text in English, next to the code that uses it. Text tied to a fixed key (stage, status, rule, decision, outcome) lives in that key's map in `core/` (`STAGE_LABELS`, `STATUS_TEXT`, `HEADER_LABELS`, `RULES`, `DECISION_LABELS`, `OUTCOME_LABELS`) and is imported, not repeated. Korean appears only where it matches names on a Korean-language Jira site (preferred issue types, done-status and link-type patterns).
- Layers import downward only: `frontend → resolvers → flows → services`, and `core/` is shared by all of them. `core/` never imports `flows`, `services`, `resolvers` or `frontend`; avoid folder-level cycles.
- Place code by what it does. No `@forge/api` and no I/O: `core/`. Calls an external system: `services/`, as a thin client with no business judgment or user-facing text. Combines services to finish one business task: `flows/`; it takes plain values (project key, log text), never the Forge `context`, so resolvers and future Rovo actions can share it. Reads `context` and orchestrates: `resolvers/`.
- Add a folder only when it enforces a layer boundary (like `flows/` keeping `core/` pure) or holds one removable feature (like `demo/`). Do not create folders for one or two files otherwise. Static input values go in `data/`.
- Name Forge entry points after the Forge concept (`resolvers/`; a future Rovo action or trigger gets its own folder, not `resolvers/`). Name UI entry files after the module they serve (`ProjectPage.jsx`, `IssuePanel.jsx`) and keep `manifest.yml` resource keys in step (`project-page`, `issue-panel`). Avoid generic names such as `page.jsx` or `index.jsx` except for required entry files (`src/index.js`) and re-exports.
- Read project, issue, user and cloud ids from the Forge `context`, never from the payload. Write resolvers re-analyze the log on the server instead of trusting analysis sent by the UI.
- Resolvers and services return `{ error: '<human-readable message>' }` instead of throwing, and partial failures as `warnings: string[]`. Log fallbacks with `console.warn('[resolverName] …')` so they show in `forge logs`.
- Use `route` template literals for Jira REST paths and the existing `jqlValue` helper for JQL values.
- UI Kit components only (`@forge/react`, `render: native`). Keep state and invoke logic out of render components; consider splitting a component past ~150 lines.
- Refactors keep behavior unchanged: update tests to mirror moved code, fix path mentions in `docs/`, `README.md` and the layout above, then run `npm run verify`.
- Docs describe only what is implemented and settled. Keep `docs/architecture.md` to stack, modules, resolvers and layout, and do not write unfinalized specifics (for example the current HDMI recognition rules) into `CLAUDE.md` or `docs/` as fact.

## Git, PR and Issue language

- Write commit messages and pull request titles in English.
- Write pull request descriptions and issue titles and bodies in Korean.

## Testing & formatting

- Before pushing: `npm run verify` (Prettier check + lint + tests). The Husky `pre-push` hook runs it and CI runs it too; do not bypass it with `--no-verify`.
- Formatting: `npm run format` to fix, `npm run format:check` to verify (`.prettierrc.json`).
- Tests: `npm test` (Jest, Babel config inline in `package.json`; do not add a root Babel config file, it can affect Forge bundling).
- Lint: `npm run lint` (ESLint 9 flat config; stay on 9 because `eslint-plugin-react` does not support 10). `npm run lint:fix` to fix.
- Test pure modules directly. For services and resolvers, `jest.mock('@forge/api', () => require('./forgeApiMock'))` and assert on `mocks.requestJira` / `mocks.requestTeamworkGraph` / `mocks.fetch`.
- `forge` CLI commands (deploy, install, tunnel, logs) need the user's Atlassian login and run on the user's PC in PowerShell, not in a cloud session.
- Deploy and test on the shared demo site `one-atlas-kjct.atlassian.net` (development environment, has Rovo, expires 2027-03-05). Install with `forge install --product jira --site one-atlas-kjct.atlassian.net`, not `--demo-site`, which picks the caller's own demo site.
