# data/spec: where the judgement rules come from

Most rules, thresholds and constants in this app were drafted with AI help. This folder makes them checkable: every protocol fact the code relies on is tied to a quoted passage in a public document, and every number that has **no** public basis is labelled as policy.

## Files and fields

**`sources.json`**: one entry per cited document.

| Field     | Meaning                                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | Short name that claims refer to.                                                                                                          |
| `title`   | Title of the document.                                                                                                                    |
| `url`     | Link to the original page; `npm run spec:fetch` downloads it.                                                                             |
| `tier`    | `primary-open` (open source code or patches), `secondary` (vendor or encyclopedia text), `real-world-log` (a bug report with a real log). |
| `license` | Terms we rely on when quoting it.                                                                                                         |

**`claims.json`**: one entry per fact or value the code depends on.

| Field       | Meaning                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------- |
| `id`        | Name of the claim.                                                                                            |
| `statement` | What the code assumes, in one sentence.                                                                       |
| `sourceId`  | The source it comes from. Present means the claim is sourced; absent means it is a policy.                    |
| `excerpts`  | Verbatim quotations from that source (sourced claims only). Every one must appear on the page.                |
| `note`      | Why no public source exists (policy claims only).                                                             |
| `appliesTo` | The code the claim governs: `file` and the `symbol` (a constant or function name) that the file must declare. |

**`lock.json`**: written by `npm run spec:fetch`, never by hand.

| Field     | Meaning                                                                                 |
| --------- | --------------------------------------------------------------------------------------- |
| `sources` | Per source id: `retrievedAt` (when it was fetched) and `sha256` of its page text.       |
| `claims`  | Per sourced claim id: `true` if every excerpt was found on the page, otherwise `false`. |

## How it is checked

1. Run `npm run spec:fetch` by hand when sources or claims change. It downloads each source, converts it to plain text, and checks that every excerpt appears verbatim (whitespace, quotes, dashes and citation markers normalized). A missing excerpt fails the run and prints the nearest text on the page, so the quote can be corrected.
2. `npm test` (`test/specData.test.js`) works offline. It checks that every sourced claim cites a known source, that policy claims explain themselves, that each `appliesTo` file declares its symbol as a constant or function, and that every sourced claim is `true` in `lock.json`.

Page text is not committed (most sources are copyrighted); `lock.json` records its hash and fetch time instead. Excerpts are short quotations with a link to the original.

## What this does not prove

- The HDMI 2.1, CTA-861 and HDCP 2.3 specifications are not publicly redistributable. Where a claim comes from the specification, we cite a public secondary source that describes it (Linux kernel sources, vendor documentation). Those sources are weaker evidence than the specification itself, which is why each source has a `tier`.
- A verified excerpt shows that the cited page says it, not that the page is right.
- Claims without a `sourceId` are product decisions (thresholds, priorities, the log format). They are listed so nobody mistakes them for standards.

## Known gaps between code and sources

- HDCP: sample logs use `version=2.3 ... reason=RI_MISMATCH`. Ri/Ri' is HDCP 1.x link verification; HDCP 2.x fails on the locality check (L vs L', 20 ms). The generator should use a 2.x reason.
- FRL bandwidth is compared against the raw 48 Gbps; FRL uses 16b/18b encoding, so usable bandwidth is about 88.8% of that.
- The CEC-address repeater heuristic and the 4:2:2 bandwidth factor are not backed by a source.
- Real-world logs cover HPD and EDID behaviour only; FRL training and HDCP events in samples are simulated.
