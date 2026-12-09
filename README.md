# HDMI Log Analyzer — Protocol-Aware Decision Gate for Jira

> Built on Atlassian Forge for **Codegeist 2026: Build with Context. Ship with Confidence.**

**HDMI Log Analyzer** turns raw HDMI 1.4 / 2.0 / 2.1 handshake logs and EDID bytes into verified, context-aware Jira triage decisions—without hardware protocol analyzers, external databases, or unverified LLM guesswork.

1. **Build with Context**: Before writing anything to Jira, the **Decision Gate** queries **Atlassian Teamwork Graph** (with automatic JQL fallback) to surface open duplicate tickets, past resolved root causes/fixes in the same protocol stage, **known causes** grouped from confirmed root causes (with the verified fix, affected models and customers, firmware concentration, and who fixed it), and the best-matched engineering team. **Rovo Agent** (`hdmi-evidence-agent`) and read-only **MCP Tools** (`hdmi-evidence-mcp`) expose the same deterministic analysis and guardrails to conversational and external IDE workflows.
2. **Ship with Confidence**: Analysis runs as a pure, deterministic state-machine and rule engine (`HPD → EDID → Link [FRL/TMDS] → HDCP → VIDEO`), inspects real 128B–512B E-EDID bytes (CTA-861 HF-VSDB, also inside DisplayID extensions) (retail model name, `Max_TMDS_Clock`, `HDR10/HLG`, `VRR`, `DSC 1.2a`, `Max_FRL_Rate`), runs an automated **5-path bandwidth compatibility check**, generates a **5-line Lab Reproduction Recipe**, explicitly flags **PC/Source telemetry blind spots**, and enforces a **Citation & Causal Guardrail Validator** before anything reaches Jira.

Zero external egress is declared by default (**Runs on Atlassian** eligible), and all state is stored in standard Jira fields and issue properties (`hdmi-analysis`, `hdmi-verdict`, `hdmi-resolution`, `hdmi-cause`).

---

## Judge Quick-Test Path (3 Clicks · Zero External Setup)

Only a standard Jira Software project with issue-creation permission is required:

1. Open your Jira project sidebar and click **HDMI Log Analyzer**.
2. Click **Load demo history** to seed 12 simulated historical HDMI tickets (resolved + open) and 9 known cause tickets so the Decision Gate demonstrates duplicate detection, known causes, past resolution notes, and team routing. It first asks for confirmation, then deletes the demo tickets this app created earlier in the project (labels `hdmi-demo-seed-v2`, `hdmi-demo-sample`; tickets you created yourself are never touched).
3. Choose a sample (or a random log), click **Analyze**, follow the Decision Gate, and create the ticket. Then open the created issue and click **HDMI Analysis** once in the app menu next to the issue title to inspect the **Issue Panel** (SVG stage state-machine diagram, pin-level check, EDID byte inspection, video mode check, blind-spot hypotheses, validator guardrails, and reproduction verdict buttons).

### Key Capabilities & Interactive Checks

- **Case Confirmation**: Every new ticket or appended evidence issues a shareable **Case Confirmation** (`Case ID`, connected hardware chain, and a 5-line **Lab Reproduction Recipe** to prevent "No Trouble Found" delays).
- **HDMI 1.4 / 2.0 / 2.1 Bandwidth & Switch-Path Verification**: Calculates pixel clock (MHz) and link bandwidth (Gbps) from requested timings, distinguishes **"replace with certified HDMI 2.1 cable"** from **"sink port EDID cap / Deep Color OSD off"**.
- **Multi-Device Topology, EDID Feature Decoding & Pin-Level Check**: Works across monitors, TVs, projectors, soundbars/AVRs, splitters, and capture cards. Decodes EDID retail model name (`0xFC`), `Max_TMDS_Clock`, `HDR10/HLG`, `VRR` range, `DSC 1.2a`, and `HF-VSDB Max_FRL_Rate`, while checking all 5 physical/register channels (`Pin 18 +5V_PWR`, `Pin 19 HPD`, `Pin 15/16 DDC`, `Pin 1–12 CLK/FRL Lanes & SCDC CED errors`, `Pin 13 CEC`) using digital `HIGH`/`LOW` levels read from the log.
- **Test Your Own Connected HDMI Device in 10 Seconds**: Expand the built-in 1-line read-only Windows PowerShell or Linux `drm` helper under **Log input** to extract the live EDID hex (128B–512B) from your own connected monitor/TV/projector and inspect it directly in Jira.
- **Known Causes (Knowledge Graph)**: In the issue panel, **Root cause** links a solved ticket to a known cause ticket (pick one or create one), with the fix and whether it was verified. The Decision Gate then groups confirmed tickets of the same stage by cause, ranks the causes closest to the new log (same sink model, firmware, cable, customer), flags when most tickets of a cause sit on one sink firmware, and warns when the new display runs that same model and firmware. Cases and causes are linked with Jira issue links, so Teamwork Graph and Rovo see the same relationships.
- **Empty Issue Panel Fallback**: Opening **HDMI Analysis** on any existing Jira issue with no stored analysis offers a single **Load sample analysis into this issue** button so judges never hit a dead end.
- **Deterministic Random Logs**: Pick **Random log** in the log list, then choose a problem and a seed to generate a fresh log (same seed → identical log; different seed → varied timestamps, ports, modes, and synthesized EDID payloads).
- **Causal Guardrail Demo**: Click **Inject unverified causal claim** inside any analysis view to watch the validator catch and block phantom line citations (e.g. `L99`) and premature causal overclaims (`"proves that"`, `"100% confirmed"`, `"rules out all PC"`).

---

## Screens, Rovo Agent & MCP Tools

| Surface                 | Forge Module                         | Purpose                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **HDMI Log Analyzer**   | `jira:projectPage` (UI Kit)          | demo history loader, seeded log generator, protocol analysis, Teamwork Graph Decision Gate                                                                                                                                                                                                                                                             |
| **HDMI Analysis**       | `jira:issuePanel` (UI Kit)           | SVG stage diagram, pin/SCDC check, EDID binary breakdown, video mode check, rule evidence, blind-spot cards, causal validator demo, verdict buttons, root cause                                                                                                                                                                                        |
| **HDMI Evidence Agent** | `rovo:agent` (`hdmi-evidence-agent`) | Conversational triage backed by `analyze-hdmi-log` (`GET`), `find-related-context` (`GET`), and `create-or-add-evidence` (`CREATE`, with gate fallback link)                                                                                                                                                                                           |
| **HDMI Evidence MCP**   | `rovo:mcp` (`hdmi-evidence-mcp`)     | Exposes read-only tools (`analyze-hdmi-log`, `find-related-context`) returning structured `diagnosis`, `edidSummary`, `linkDiagnosis`, `guardrails`, `playbook`, `nextRecommendedAction`, and self-correcting `howToFix` errors. `analyze-hdmi-log` also takes `edidHex` alone for an EDID capability check (decoded EDID plus which common modes fit) |

---

## How It Works

### At a glance

```mermaid
flowchart LR
    LOG["HDMI log<br/>+ EDID bytes"] --> PARSE["Parse<br/>events and header"]
    PARSE --> STAGES["5 stages<br/>HPD, EDID, Link, HDCP, VIDEO"]
    PARSE --> RULES["Rules R1-R6"]
    STAGES --> VERDICT{"Verdict"}
    RULES --> VERDICT
    VERDICT --> VALID["Validator<br/>checks cited lines"]
    VALID --> GATE["Decision Gate"]
    TWG[("Teamwork Graph<br/>teams, work items")] --> GATE
    JQL[("Jira search<br/>duplicates, history")] --> GATE
    GATE -->|"person confirms"| JIRA["Jira ticket<br/>+ evidence + assignee"]
    ROVO(["Rovo Agent / MCP"]) -.->|"same analysis and gate"| GATE
```

### 1. From log to verdict

Every resolver and Rovo action runs the same pure function (`analyzeAndValidate`), so the screen, the ticket text and the agent always agree.

**Log format** (`src/core/analysis/parser.js`): one event per line, plus optional `#` header lines for device context.

```text
# sink=Monitor-Kite27 fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="After resuming from sleep the screen flickers"
09:14:02.120 SNK HPD state=HIGH pwr_5v=HIGH
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT
09:14:03.210 SRC TMDS_FALLBACK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60
```

- `HH:MM:SS.mmm SRC|SNK EVENT key=value ...`: `SRC` is the source (PC, console), `SNK` the sink (monitor, TV).
- Known events: `RESUME`, `HPD`, `EDID_READ`, `MODE_REQUEST`, `FRL_TRAIN`, `TMDS_FALLBACK`, `HDCP_AUTH`, `VIDEO`, `ERROR`. Lines that do not match are reported as unrecognized instead of being dropped silently.
- `edid=<hex>` on an `EDID_READ` line (or `# edid=` in the header) carries real E-EDID bytes for the EDID decoder.
- This line format is defined by this app. Real hardware does not write such lines, so real captures are converted into it (for example with `tools/collect-windows/`). The built-in samples are **synthetic (Simulated)** data with fictional devices.

**Stages** (`src/core/analysis/stages.js`): the connection is judged in order `HPD → EDID → Link (FRL/TMDS) → HDCP → VIDEO`. Each stage ends as `Passed`, `Passed (degraded)` (for example FRL failed but TMDS fallback brought video up), `Failed`, `Not in log (skipped)` (for example no HDCP for unprotected content) or `Not reached`. The analysis also reports the last passed stage and the first failed one.

```mermaid
flowchart LR
    HPD["HPD"] --> EDID["EDID"] --> LINK["Link<br/>FRL / TMDS"] --> HDCP["HDCP"] --> VIDEO["VIDEO"]
    R1["R1 HPD Storm"] -.-> HPD
    R6["R6 No EDID after HPD"] -.-> EDID
    R2["R2 EDID Read Failure"] -.-> EDID
    R3["R3 No video after FRL failure"] -.-> LINK
    R4["R4 TMDS fallback"] -.-> LINK
    R5["R5 HDCP failure"] -.-> HDCP
```

**Rules R1–R6** (`src/core/analysis/rules.js`): each rule is a small function over the parsed events that returns its evidence lines or nothing. Hits are sorted by suggested priority, and the top hit is the primary finding.

**Verdict** (`src/core/constant/verdict.js`):

| Verdict   | Meaning                                                            |
| --------- | ------------------------------------------------------------------ |
| `issue`   | At least one rule matched.                                         |
| `normal`  | No rule matched and the log reaches `VIDEO state=ON`.              |
| `unknown` | No rule matched and there is no `VIDEO ON` either: not enough log. |
| `empty`   | No events were found in the input.                                 |

Before anything is shown or stored, the **Validator** checks that every cited evidence line exists in the log and drops the ones that do not.

### 2. Decision Gate

```mermaid
flowchart TD
    V{"Verdict"} -->|normal| N["Normal<br/>no ticket needed"]
    V -->|"unknown / few evidence lines"| H["Hold<br/>request more logs"]
    V -->|issue| D{"Open ticket with<br/>the same rule?"}
    D -->|yes| A["Add evidence<br/>to the existing ticket"]
    D -->|no| NEW["File a new ticket<br/>priority from top rule"]
```

For an `issue` verdict, the gate (`src/flows/runGate.js`, `src/core/gate/recommend.js`) recommends one of four decisions. Nothing is written to Jira until a person confirms.

| Decision                               | Recommended when                                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Normal (no ticket needed)**          | The verdict is `normal`.                                                                                   |
| **Hold (request more logs)**           | No rule matched, or the top rule has fewer than 3 evidence lines. The gate lists what to collect.          |
| **Add evidence to an existing ticket** | An open ticket with the same rule prefix (`[HDMI R4] ...`) already exists; the closest match is suggested. |
| **File a new ticket**                  | Otherwise. The priority comes from the top rule.                                                           |

The recommendation is a suggestion: the person can pick any of the four decisions, and the choice is recorded on the ticket. Afterwards, the issue panel records the reproduction result (`Confirmed`, `Rejected` or `Needs more data`) and the **Root cause**, which feeds the known causes shown by later gates.

### 3. Assignee recommendation with Teamwork Graph and Rovo

The gate picks a team and one person from the context of the project. All Teamwork Graph calls run as the signed-in user (`asUser`) and never write.

```mermaid
flowchart TD
    A["Analysis: stage + rule"] --> B["Teamwork Graph<br/>project work items"]
    A --> C["Jira search<br/>done tickets of the same stage"]
    A --> T["Teamwork Graph<br/>project teams and members"]
    B --> DUP["Open duplicates"]
    C --> SOLVED["Who solved this stage before"]
    T --> LOAD["HDMI tickets each member holds now"]
    SOLVED --> RANK["Rank teams by tickets solved"]
    LOAD --> PICK
    RANK --> PICK["Pick the person<br/>most solved, then lowest load"]
    PICK --> PRE["Preselected as Assignee<br/>on the new ticket"]
```

1. **Open duplicates.** Teamwork Graph lists the project's most recently updated work items (up to 100); items whose summary starts with the same `[HDMI Rn]` tag and are not done count as duplicates. If Teamwork Graph fails or finds none, a JQL search for open issues with the same stage and rule labels is used instead.
2. **Resolution history.** A JQL search finds done tickets with the same stage label (same rule first) and counts who resolved them. The latest few also show their last comment as the fix that worked.
3. **Teams.** Teamwork Graph returns the Atlassian Teams that contribute to the project, up to 3 teams with up to 5 members each. For each member it counts the HDMI case tickets (`[HDMI Rn]` summaries) currently assigned to them.
4. **Team ranking.** Each member gets a `solved` count from step 2. Teams are ordered by the sum, so the team that has actually fixed this stage before comes first and becomes the recommended team.
5. **Assignee.** In the recommended team (the first team that has people with an account), the gate picks the member with the most tickets solved in this stage; ties go to the member with the fewest HDMI tickets assigned. The person is preselected as **Assignee** when creating the ticket and can be changed or cleared. If Jira rejects the assignment, the ticket is created unassigned and a warning is shown.

If Teamwork Graph is unavailable or the project has no linked team, the gate still works: duplicates and history come from JQL, and no team or assignee is suggested.

**Rovo Agent and MCP.** `analyze-hdmi-log` and `find-related-context` call the same analysis and gate, so the agent reports the same duplicates, history, owner teams, known causes and `recommendedAssignee`. The Rovo `create-or-add-evidence` action only runs after the user agrees, and when the gate recommends anything other than a new ticket or adding evidence it writes nothing and returns a link to the screen. It does not set an assignee itself; assigning happens in the project page. The MCP server exposes only the read-only tools.

### Code layers

```mermaid
flowchart TD
    UI["frontend<br/>Project page, Issue panel"] --> RES["resolvers"]
    ROVOA["rovo<br/>agent and MCP actions"] --> FLOWS
    RES --> FLOWS["flows<br/>gate, tickets, record, knowledge"]
    FLOWS --> SVC["services<br/>Jira REST, Teamwork Graph"]
    CORE["core<br/>pure analysis and gate logic"]
    UI -.-> CORE
    RES -.-> CORE
    FLOWS -.-> CORE
```

### 4. How far the rules can be trusted

R1–R6 are practical triage heuristics, not a transcription of the HDMI or HDCP specifications.

- The thresholds of **R1** (6 state changes within 2 s) and **R6** (2 s wait for an EDID read) and the suggested priorities (including High vs. Highest) are policy values chosen for this app. The HDMI specification does not define them.
- The R5 sample reason `RI_MISMATCH` is a Ri value check from HDCP 1.x. HDCP 2.x authenticates differently (for example the locality check), so treat that token in the 2.x samples as illustrative.
- Pin numbers, the FRL rate table, SCDC register locations and the TMDS clock limits follow the public HDMI documentation. The log line format and `reason` tokens are defined by this app.
- Every ticket presents causes as **candidates**, and the Validator blocks overclaims such as "proves that" or "rules out all PC".

---

## Deterministic Rule Set (`src/core/analysis/rules.js`)

| ID   | Rule Title                          | Stage             | Suggested Priority | Condition                                                                       |
| ---- | ----------------------------------- | ----------------- | ------------------ | ------------------------------------------------------------------------------- |
| `R1` | HPD Storm                           | `HPD`             | High               | `≥ 6` HPD state transitions within `2.0s`                                       |
| `R2` | EDID Read Failure                   | `EDID`            | High               | All `EDID_READ` attempts fail (`CHECKSUM_FAIL`, `TIMEOUT`, etc.)                |
| `R3` | No Video After FRL Training Failure | `Link (FRL/TMDS)` | Highest            | `FRL_TRAIN` fails with no subsequent `VIDEO state=ON`                           |
| `R4` | TMDS Fallback After FRL Failure     | `Link (FRL/TMDS)` | Medium             | `FRL_TRAIN` fails → `SRC TMDS_FALLBACK` → lower-mode `VIDEO state=ON`           |
| `R5` | HDCP Authentication Failure         | `HDCP`            | High               | `HDCP_AUTH` result is not `OK` (for example a failed authentication or timeout) |
| `R6` | No EDID Read After HPD              | `EDID`            | Medium             | No `EDID_READ` within `2.0s` after `HPD state=HIGH` (when `R1` is absent)       |

---

## Platform Limits & Privacy Notes

- **Zero External Egress (Default)**: Runs entirely on Forge (`nodejs22.x`) with no external network calls.
- **Jira Issue Property Limit (32 KB)**: Stored raw logs in `hdmi-analysis` are capped at `12,000` characters (`STORED_LOG_CHARS`), and `hdmi-verdict` retains the latest `50` decision/outcome entries.
- **Teamwork Graph Preview & Team Seeding**: Teamwork Graph curated queries degrade gracefully to JQL search when unavailable or when no Atlassian Team is linked. Demo tickets are replaced (not duplicated) each time you fill demo values.
- **Rovo Availability**: Test sites without Rovo enabled still run the complete analysis, Decision Gate and Jira issue panel workflow standalone.

---

## Repository Structure

```text
manifest.yml                     Forge app manifest (project page, issue panel, rovo:agent, rovo:mcp, actions)
src/index.js                     Forge function entrypoint
src/core/constant/               Shared constants (stage / rule / outcome ids, HDMI limits, adapter kinds, header labels)
src/core/analysis/               Pure functions: parser, stages, rules, edid, bandwidthMatrix, signalTelemetry, hypotheses, causalValidator, logGenerator, diagramSvg, timeline, ticket, validator
src/core/gate/                   Pure functions: recommend, history, verdict, knowledge
src/flows/                       Orchestration flows: runGate, tickets, record, knowledge
src/rovo/                        Rovo/MCP action entry points (response builder: src/core/analysis/solution.js)
src/demo/                        Demo history seeder (12 synthetic past HDMI tickets, 9 known causes) and demo ticket cleanup
src/data/samples.js              5 built-in synthetic HDMI + SCDC + EDID hex samples
src/resolvers/                   Forge UI Kit backend resolvers
src/services/                    Jira REST, Teamwork Graph (asUser)
src/frontend/                    Forge UI Kit React components (ProjectPage, IssuePanel, AnalysisView, StageDiagram, CaseConfirmation, HardwareContextPicker, RealDeviceHelper, DecisionGate, KnownCauses, RootCause, DemoHistory, EmptyPanel, ErrorMessage)
test/                            Jest unit test suites
```

---

## Local Development & Deployment

```bash
npm install
npm run verify   # prettier --check + eslint + jest
```

### Deploy to Your Jira Cloud Site

Team development and testing use the shared demo site `one-atlas-kjct.atlassian.net` (development environment, Rovo enabled). It is a Forge demo site that **expires on 2027-03-05** and cannot be extended with the CLI, so keep nothing there you want to keep. Install with `--site`, not `--demo-site` (which picks the caller's own demo site).

```bash
forge login
forge lint -e development
forge deploy -e development
forge install --product jira --site one-atlas-kjct.atlassian.net -e development
# After scope or module updates:
forge install --upgrade --product jira --site one-atlas-kjct.atlassian.net -e development
```

### Testing a PR Before Merge

1. `gh pr checkout <N>`, `npm ci`, `npm run verify`: enough for changes to the analysis only.
2. UI or resolver changes: run `forge tunnel -e development`, then refresh the Jira page (Chrome or Firefox). Only your own requests run your local code, but Jira writes are real: use a scratch project, not the team's demo project.
3. Manifest, Rovo or MCP changes: use a personal environment: `forge environments create`, then `forge deploy -e <name>` and `forge install --product jira --site <your-site> -e <name>`.
