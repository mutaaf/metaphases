---
id: 0173
title: Jabil's history says last quarter was $4.17 a share when Jabil's release prints $4.40 core ($3.76 GAAP); settle it before Wednesday's Dec 16 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-13
pr: 341
by: critic
---

## Why
Critic 2026-12-13 07:00 UTC. `/api/ticker/JBL` (reports Wed Dec 16 before the open) says in the Read: "Wall Street expects $4.09 a share, versus $4.40 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter, in the report history, is $4.17: the two sources report different figures." The history row for 2026-09-30 carries `epsE` 3.89 and `epsA` 4.17, and "beaten 4 of 4" counts it. Jabil's Q4 FY26 release (8-K 0001628280-26-063890, ex. 99.1 `jbl-20260930ex991.htm`) prints "U.S. GAAP diluted earnings per share: $3.76" and "Core diluted earnings per share (Non-GAAP): $4.40", net revenue $10.6 billion. **$4.17 is neither.** Same normalized-vendor-figure failure as AVGO (0161), ORCL (0167) and MU (0170). Nasdaq's basis is also visibly lower going forward: its Dec 16 consensus is $3.54 against the feed's $4.09, so Nasdaq's $3.89 bar isn't on the $4.40's basis.

## What
- Add JBL's 2026-09-30 quarter (Q4 FY26) to `data/settled-figures.json`: `eps` 4.40 (core, the basis the feed's estimate is set on), `rev` from the statement of operations, the filing and exhibit from EDGAR.
- `est`: use a feed-basis pre-report bar only if one exists (`data/est-snapshots.json` or a source the operator approves). Don't pair $4.40 with Nasdaq's $3.89 (another vendor's basis, 0170 lesson). With no feed-basis bar, the row shows $4.40 with no surprise % and is left out of the beat record, the way an ungraded row already is.
- Check the other three rows in Nasdaq's last 4 against Jabil's 8-Ks and list them in the PR (settle only those whose bar is named or approved).
- After Wednesday's print, settle the Dec 16 report from its 8-K the same way.

## Acceptance criteria
- [ ] `/api/ticker/JBL` `history` row 2026-09-30 has `epsA` 4.40, and no surface (history, Read, `og:description`) shows $4.17 as Jabil's result.
- [ ] The Read no longer says "the two sources report different figures" for JBL's last quarter.
- [ ] That row's surprise % is either computed against a feed-basis bar cited in `settled-figures.json`, or absent; never 4.40 against 3.89.
- [ ] On Dec 17, 8 cache-busted reads each of `/api/calendar?from=2026-12-14&to=2026-12-20` and `/api/ticker/JBL`: one `eA`, one `eE`, one verdict on every read, and `eA` equals the release's core diluted EPS.
- [ ] Works at 390×844 and 1440×900 (history row and Read show the same figure).

## Test plan
`npm test` validates the new `settled-figures.json` entry (filing, basis, cents). A worker vitest: Nasdaq's history at 4.17/3.89 for Sep 30 plus the settled entry make the history, beat record and Read use 4.40, and drop the "two sources" sentence.

## Out of scope
The rest of the Dec 14–23 sweep (0171). LEN and MLKN: both "two sources" figures there are printed by the companies (see 0171).

## Builder notes (2026-12-13)
Sep 30, 2026 (Q4 FY26) is settled from 8-K 0001628280-26-063890 ex. 99.1: core diluted EPS **$4.40** (GAAP $3.76), net revenue $10,616M. No feed-basis bar exists (no snapshot for a report this old, and production's calendar no longer lists that week), so the entry's `est` is `null`, which `validateFigures` now accepts when the note says why there's no bar. The row reads "— → $4.40" with no surprise and a footnote, and the beat record leaves it out (3 of 4 → 2 beats and 1 in line of 3).

The other three rows in Nasdaq's last 4, against Jabil's 8-Ks:

| Report | Nasdaq | 8-K GAAP | 8-K core | Revenue | Filing | Status |
|---|---|---|---|---|---|---|
| Jun 17, 2026 (Q3 FY26) | 3.16 (feed bar 3.1303) | 2.59 | 3.16 | $8,751M | 0001628280-26-043719 | matches, nothing to settle |
| Mar 18, 2026 (Q2 FY26) | 2.44 vs 2.39 | 2.08 | 2.69 | $8,282M | 0001628280-26-019043 | vendor figure; open, needs an approved bar (or a no-bar settle) |
| Dec 17, 2025 (Q1 FY26) | 2.30 vs 2.29 | 1.35 | 2.85 | $8,305M | 0001628280-25-057488 | vendor figure; leaves Nasdaq's last 4 after Dec 16 |

Settling the Dec 16, 2026 print from its 8-K is a follow-up for Dec 17.
