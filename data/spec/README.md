# data/spec: where the judgement rules come from

Most rules, thresholds and constants in this app were drafted with AI help. This folder makes them checkable: every protocol fact the code relies on is tied to a quoted passage in a public document, and every number that has **no** public basis is labelled as policy.

| File           | Purpose                                                                                                                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sources.json` | The documents we cite: URL, publisher, kind, tier (`primary-open`, `secondary`, `real-world-log`) and license.                                                                                                                                             |
| `claims.json`  | One entry per claim. `basis: "sourced"` entries carry verbatim `excerpts` from one source. `basis: "policy"` entries say plainly that no public source defines the value. Each entry lists the code it governs (`appliesTo`: file and symbol).             |
| `lock.json`    | Written by `npm run spec:fetch`: retrieval time, HTTP status, SHA-256 of the page text, and whether every excerpt was found. `generatedBy` links the GitHub Actions run whose log shows the same results; it is copied from that run, not written by hand. |

## How it is checked mechanically

1. `npm run spec:fetch` downloads each source, converts it to plain text, and checks that every excerpt appears verbatim (whitespace, quotes and dashes normalized). A missing excerpt fails the run.
2. The GitHub workflow `Spec sources` runs it on every change to this folder and weekly, so a quote that disappears from a page is noticed.
3. `npm test` (`test/specData.test.js`) checks that every claim cites a known source, that policy claims explain themselves, that each `appliesTo` file really contains its symbol, and, once `lock.json` exists, that every sourced claim is verified.

Page snapshots are not committed (most sources are copyrighted); `lock.json` records their hash and fetch time instead. Excerpts are short quotations with a link to the original.

## What this does not prove

- The HDMI 2.1, CTA-861 and HDCP 2.3 specifications are not publicly redistributable. Where a claim comes from the specification, we cite a public secondary source that describes it (Linux kernel sources, vendor documentation). Those sources are weaker evidence than the specification itself, which is why each source has a `tier`.
- A verified excerpt shows that the cited page says it, not that the page is right.
- `basis: "policy"` entries are product decisions (thresholds, priorities, the log format). They are listed so nobody mistakes them for standards.

## Known gaps between code and sources

- HDCP: sample logs use `version=2.3 ... reason=RI_MISMATCH`. Ri/Ri' is HDCP 1.x link verification; HDCP 2.x fails on the locality check (L vs L', 20 ms). The generator should use a 2.x reason.
- FRL bandwidth is compared against the raw 48 Gbps; FRL uses 16b/18b encoding, so usable bandwidth is about 88.8% of that.
- The CEC-address repeater heuristic and the 4:2:2 bandwidth factor are not backed by a source.
- Real-world logs cover HPD and EDID behaviour only; FRL training and HDCP events in samples are simulated.
