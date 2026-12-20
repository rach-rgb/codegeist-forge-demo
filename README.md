# HDMI Log Analyzer — Protocol-Aware Decision Gate for Jira

> Built on Atlassian Forge for **Codegeist 2026: Build with Context. Ship with Confidence.**
>
> **Demo Video:** [Watch on YouTube](https://youtu.be/9ku9RxVT8fw)

**HDMI Log Analyzer** turns normalized HDMI 1.4 / 2.0 / 2.1 handshake event logs (one event per line: `HH:MM:SS.mmm SRC|SNK EVENT key=value`) and EDID bytes into verified, context-aware Jira triage decisions—without hardware protocol analyzers, external databases, or unverified LLM guesswork.

1. **Build with Context**: Before writing anything to Jira, the **Decision Gate** combines **Atlassian Teamwork Graph** (project issues for open duplicate candidates with automatic JQL fallback, plus linked Atlassian teams and team members) with **Jira history and issue properties** to surface open duplicate tickets, past resolved root causes/fixes in the same protocol stage, **known causes** grouped from confirmed root causes (with the verified fix, affected models and customers, firmware concentration, and who fixed it), and the best-matched engineering team and assignee. The **Next step** section of the project page (the gate's screen) shows this in two tabs: **What to do** (a verified fix when one is known, and where the ticket goes if it still happens), **How we decided** (the recommendation and why, then one picture from the log to similar tickets, known causes, who fixed them and the owner team, with links to the tickets behind it). **Rovo Agent** (`hdmi-evidence-agent`) and read-only **MCP Tools** (`hdmi-evidence-mcp`) expose the same deterministic analysis and guardrails to conversational and external IDE workflows.
2. **Ship with Confidence**: Analysis runs as a pure, deterministic state-machine and rule engine (`HPD → EDID → Link [FRL/TMDS] → HDCP → VIDEO`), inspects real 128B–512B E-EDID bytes (CTA-861 HF-VSDB, also inside DisplayID extensions) (retail model name, `Max_TMDS_Clock`, `HDR10/HLG`, `VRR`, `DSC 1.2a`, `Max_FRL_Rate`), runs an automated **video mode check** (whether the requested mode fits the display and link), generates a **5-line Lab Reproduction Recipe**, explicitly flags **PC/Source telemetry blind spots**, and enforces a **Citation & Causal Guardrail Validator** before anything reaches Jira.

The Forge runtime declares no third-party external egress domains (**Runs on Atlassian** eligible). Jira REST and Teamwork Graph are called through Forge's Atlassian APIs, and all state is stored in standard Jira fields and issue properties (`hdmi-analysis`, `hdmi-verdict`, `hdmi-resolution`, `hdmi-cause`, `hdmi-demo-owner`). When enabled, the optional `rovo:mcp` module allows authorized external AI clients to connect and read allowed read-only analysis results.

---

## Judge Quick-Test Path (3 Clicks · Zero External Setup)

Only a standard Jira Software project with issue-creation permission is required:

1. Open your Jira project sidebar and click **HDMI Log Analyzer**.
2. Click **Load demo history** to seed 15 simulated historical HDMI tickets (resolved + open) and 10 known cause tickets so the Decision Gate demonstrates duplicate detection, known causes, past resolution notes, and team routing. It first asks for confirmation, then deletes only demo tickets created earlier by this app in the current project that match both a demo label (`hdmi-demo-seed-v2`, `hdmi-demo-sample`) and verified `hdmi-demo-owner` ownership metadata (tickets you created yourself, and older demo tickets created by prior versions without ownership metadata, are never deleted automatically—delete legacy demo tickets manually once if needed).
3. On the **Try sample** tab choose a symptom (or use **Check my PC**, Windows only), click **Analyze**, follow the Decision Gate, and create the ticket. Then open the created issue and click **HDMI Analysis** once in the app menu next to the issue title to inspect the **Issue Panel** (SVG stage state-machine diagram, reported signal-state check, EDID byte inspection, video mode check, blind-spot hypotheses, validator guardrails, and reproduction verdict buttons).

### Key Capabilities & Interactive Checks

- **Case Confirmation**: Every new ticket or appended evidence issues a shareable **Case Confirmation** (`Case ID`, connected hardware chain, and a 5-line **Lab Reproduction Recipe** to prevent "No Trouble Found" delays).
- **HDMI 1.4 / 2.0 / 2.1 Bandwidth & Switch-Path Verification**: Calculates pixel clock (MHz) and link bandwidth (Gbps) from requested timings, distinguishes **"replace with certified HDMI 2.1 cable"** from **"sink port EDID cap / Deep Color OSD off"**.
- **Multi-Device Topology, EDID Feature Decoding & Reported Signal-State Check**: Works across monitors, TVs, projectors, soundbars/AVRs, splitters, and capture cards. Decodes EDID retail model name (`0xFC`), `Max_TMDS_Clock`, `HDR10/HLG`, `VRR` range, `DSC 1.2a`, and `HF-VSDB Max_FRL_Rate`, and summarizes the five HDMI line groups (`Pin 18 +5V`, `Pin 19 HPD`, `Pin 15/16 DDC`, `Pin 1–12 clock and data lanes with SCDC lock and character errors`, `Pin 13 CEC`) from the states the log reports. These are not electrical measurements: each line is marked as observed in the log, inferred from other events, or not observed.
- **Check My PC (Windows only)**: On the **Check my PC** tab under **Log input**, download the PowerShell script and run the shown command. It reads, without installing anything, the PC model, Windows version, GPU and driver, the connected display's name, connector, current video mode and EDID (serial number removed), and the sleep resumes and display driver recoveries Windows recorded in the last day, then copies a report to paste back. Windows does not record hot-plug, EDID reads, link training, HDCP or when video turns off, so the report has no lines for them and the analysis marks those steps as not visible instead of guessing. With no recorded events, the app shows the PC and display details with a display check. Source: [tools/pc-report](tools/pc-report).
- **Known Causes (Knowledge Graph)**: In the issue panel, **Root cause** links a solved ticket to a known cause ticket (pick one or create one), with the fix and whether it was verified. The Decision Gate then groups confirmed tickets of the same stage by cause, ranks the causes closest to the new log (same sink model, firmware, cable, customer), flags when most tickets of a cause sit on one sink firmware, and warns when the new display runs that same model and firmware. Cases and causes are linked with standard Jira issue links.
- **Recommended Assignee from Teamwork Graph**: The Decision Gate picks one engineer from the best-matched team: whoever resolved the most tickets of the same stage, then whoever is assigned the fewest open HDMI tickets. That person is preselected as the **Assignee** when you create the ticket, and you can change or clear it.
- **Root Cause Impact Hub**: Open **HDMI Analysis** on a known cause ticket to see its impact: how many tickets are linked to it, how many are open, resolved and verified, and which models, firmware and customers they affect. When you confirm a root cause on a case ticket, tick **Also move this ticket to Done** to close it in the same step. A case ticket that reaches Done without a recorded root cause shows a reminder at the top of the panel.
- **Logs Pasted Into an Issue**: When an issue has no stored analysis, **HDMI Analysis** looks for an HDMI log or an EDID dump in the description and the 20 most recent comments, and offers **Analyze this log** (or **Check this EDID**). The server reads the issue again before analyzing, stores only the analysis on that issue, and adds no comment. The Rovo actions fall back to the same pasted log when given an `issueKey` without a stored analysis.
- **Empty Issue Panel Fallback**: An issue with neither a stored analysis nor a pasted log offers **Load sample analysis into this issue** so judges never hit a dead end.
- **Evidence Guardrail**: every cited log line is checked against the log before it is shown, and the Rovo actions block claims that cite missing lines or overstate the cause.

---

## Screens, Rovo Agent & MCP Tools

| Surface                 | Forge Module                         | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HDMI Log Analyzer**   | `jira:projectPage` (UI Kit)          | demo history loader, built-in samples, protocol analysis, Teamwork Graph Decision Gate                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **HDMI Analysis**       | `jira:issuePanel` (UI Kit)           | SVG stage diagram, reported signal-state/SCDC check, EDID binary breakdown, video mode check, rule evidence, blind-spot cards, verdict buttons, root cause                                                                                                                                                                                                                                                                                                                                                                    |
| **HDMI Evidence Agent** | `rovo:agent` (`hdmi-evidence-agent`) | Conversational triage backed by `analyze-hdmi-log` (`GET`), `find-related-context` (`GET`), and `create-or-add-evidence` (`CREATE`, with gate fallback link)                                                                                                                                                                                                                                                                                                                                                                  |
| **HDMI Evidence MCP**   | `rovo:mcp` (`hdmi-evidence-mcp`)     | Exposes read-only tools (`analyze-hdmi-log`, `find-related-context`) returning structured `diagnosis` (opening with a `situation` briefing: symptom, trigger, first failure and how the video ended, the key log lines, what this log type cannot show and what to ask next), `edidSummary`, `linkDiagnosis`, `guardrails`, `playbook`, `nextRecommendedAction`, and self-correcting `howToFix` errors. `analyze-hdmi-log` also takes `edidHex` alone for an EDID capability check (decoded EDID plus which common modes fit) |

---

## How It Works

![HDMI Log Analyzer overview: flow, stages and rules, decision gate, assignee recommendation](docs/overview/overview.png)

The source of this picture is [docs/overview/overview.html](docs/overview/overview.html).

**Log format.** One event per line, with optional `#` header lines for device context. The format is defined by this app (real hardware does not write such lines), and the built-in samples are synthetic.

```text
# sink=Monitor-Kite27 fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="After resuming from sleep the screen flickers"
09:14:02.120 SNK HPD state=HIGH pwr_5v=HIGH
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT
09:14:03.210 SRC TMDS_FALLBACK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60
```

**Rovo Agent and MCP.** Both call the same analysis and gate, so chat answers match the screen, including the recommended assignee. Writing from chat is off by default: set the Forge variable `ROVO_WRITE_ENABLED` to `true` and redeploy to turn it on (`forge variables set -e <environment> ROVO_WRITE_ENABLED true`). When on, the agent is instructed to write only after the user agrees, and the server writes only what the Decision Gate recommends: a new ticket, or evidence on an open duplicate, never on hold. A ticket it creates is assigned to the recommended assignee (left unassigned with a warning if Jira rejects it). The MCP server exposes read-only tools only.

**How far the rules can be trusted.** R1–R9 are practical triage heuristics, not a transcription of the HDMI or HDCP specifications.

- The thresholds of R1 (6 state changes within 2 s), R6 (2 s wait for an EDID read), R7 (10 s after resume) and R9 (5 s after a source error) and the suggested priorities are policy values chosen for this app.
- The `RI_MISMATCH` reason in the HDCP 2.x sample logs is HDCP 1.x terminology (HDCP 2.x uses a locality check), so treat it as illustrative.
- Pin numbers, the FRL rate table, SCDC register locations and TMDS clock limits follow the public HDMI documentation.
- Causes are always presented as candidates, and the Validator blocks overclaims such as "proves that".

---

## Deterministic Rule Set

| ID   | Rule Title                          | Stage             | Suggested Priority | Condition                                                                                                                                     |
| ---- | ----------------------------------- | ----------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `R1` | HPD Storm                           | `HPD`             | High               | `≥ 6` HPD state transitions within `2.0s`                                                                                                     |
| `R2` | EDID Read Failure                   | `EDID`            | High               | All `EDID_READ` attempts fail (`CHECKSUM_FAIL`, `TIMEOUT`, etc.)                                                                              |
| `R3` | No Video After FRL Training Failure | `Link (FRL/TMDS)` | Highest            | `FRL_TRAIN` fails with no subsequent `VIDEO state=ON`                                                                                         |
| `R4` | TMDS Fallback After FRL Failure     | `Link (FRL/TMDS)` | Medium             | `FRL_TRAIN` fails → `SRC TMDS_FALLBACK` → lower-mode `VIDEO state=ON`                                                                         |
| `R5` | HDCP Authentication Failure         | `HDCP`            | High               | `HDCP_AUTH` result is not `OK` (for example a failed authentication or timeout)                                                               |
| `R6` | No EDID Read After HPD              | `EDID`            | Medium             | No `EDID_READ` within `2.0s` after `HPD state=HIGH` (when `R1` is absent)                                                                     |
| `R7` | No Video After Resume               | `VIDEO`           | High               | After `SRC RESUME`, video off or HPD low within `10s` and no video afterwards (when no more specific rule matches)                            |
| `R8` | Video Mode Lower Than Requested     | `VIDEO`           | Medium             | No `FRL_TRAIN`, and video came on in a lower mode than `MODE_REQUEST`, or the requested mode is over the EDID port limit and video stayed off |
| `R9` | Source Graphics Driver Reset        | `VIDEO`           | High               | `SRC ERROR` followed within `5s` by video off or HPD low, or the same source error twice                                                      |

`R1`–`R6` need display-side or analyzer-level logs. `R7`–`R9` also work on logs a PC can export, and need 2 evidence lines instead of 3. A header line `# capture=pc-windows` or `# capture=pc-linux` marks a PC log: stages that log type cannot show are marked as not visible instead of failed, rules that need them are skipped, and the hold hints say what that log type cannot show. A Windows PC report shows none of the five stages, so only R9 (the same driver recovery twice) can match it.

---

## Platform Limits & Privacy Notes

- **Zero External Egress (Forge Runtime)**: The Forge runtime (`nodejs22.x`) declares no third-party external egress domains and makes no direct outbound network requests to external servers. Jira REST and Teamwork Graph are called through Forge's Atlassian APIs. Separately, if an administrator enables the `rovo:mcp` module, authorized external AI clients can connect and retrieve allowed read-only analysis results—so this does not mean data can never leave Atlassian when an external MCP client is connected.
- **Jira Issue Property Limit (32 KB)**: Stored raw logs in `hdmi-analysis` are capped at `12,000` characters (`STORED_LOG_CHARS`), and `hdmi-verdict` retains the latest `50` decision/outcome entries.
- **Teamwork Graph Preview & Team Seeding**: Teamwork Graph curated queries degrade gracefully to JQL search when unavailable or when no Atlassian Team is linked. Demo tickets are replaced (not duplicated) each time you fill demo values.
- **Rovo Availability**: Test sites without Rovo enabled still run the complete analysis, Decision Gate and Jira issue panel workflow standalone.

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

### Release to Production

The installation link shared with people outside the team installs the production environment, so deploy there first. Variables are set per environment and take effect on the next deploy.

```bash
forge lint -e production
# Optional: let the Rovo agent write to Jira after the user agrees (off by default)
forge variables set -e production ROVO_WRITE_ENABLED true
forge deploy -e production
```

1. In the [Developer Console](https://developer.atlassian.com/console/myapps/), open the app, select **Distribution**, then **Edit** under **Distribution controls**.
2. Select **Sharing**, fill in the app details, save, and copy the installation link.
3. Open the link, install the app on a site that does not have it yet, and follow the [Judge Quick-Test Path](#judge-quick-test-path-3-clicks--zero-external-setup).

**Generate new link** on the same page turns off the old link. A later deploy that changes scopes needs the site admin to approve the update.

### Testing a PR Before Merge

1. `gh pr checkout <N>`, `npm ci`, `npm run verify`: enough for changes to the analysis only.
2. UI or resolver changes: run `forge tunnel -e development`, then refresh the Jira page (Chrome or Firefox). Only your own requests run your local code, but Jira writes are real: use a scratch project, not the team's demo project.
3. Manifest, Rovo or MCP changes: use a personal environment: `forge environments create`, then `forge deploy -e <name>` and `forge install --product jira --site <your-site> -e <name>`.
