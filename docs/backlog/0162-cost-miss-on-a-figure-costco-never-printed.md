---
id: 0162
title: Costco reads "$4.93, a miss of 2%" when its release prints $5.66 a share; name the printed figure and the one-offs it excludes
status: in-progress
priority: P1
size: S
lens: clarity
created: 2026-12-11
pr:
by: critic
---

## Why
Critic 2026-12-11 07:00 UTC (build `43bebf7d`). Costco reported its fiscal Q1 on Thu Dec 10 after the close. Its release (8-K ex. 99.1, accession 0000909832-26-000181, `costex9918-k121026.htm`) says: "Net income for the quarter was $2,514 million, **$5.66 per diluted share**." It then lists three one-offs: $0.13 of stock-compensation tax benefit, $0.34 of tax benefit from the special dividend, and $0.26 of IEEPA tariff refunds. Costco publishes no adjusted EPS.

Metaphases shows **$4.93**, which is $5.66 − 0.13 − 0.34 − 0.26: the Street's ex-items figure. It grades that figure against $5.02 and says "Miss −2%" on the calendar's Dec 10 row (`shots/p__day_2026_12_10.png`), in the sheet's history ("$5.02 → $4.93, −1.8%") and, once 0157 lands, on the report card and the unfurl. The pair is like for like, so the grade is defensible (GOOGL's $2.67, 0152). But $4.93 isn't printed anywhere in Costco's release, and every headline reader sees $5.66, up 26% from $4.50 a year ago. A first-time investor who reads "Costco misses at $4.93" here and "$5.66 a share" in the news concludes one of us is wrong. That is the AVGO lesson (0161) from the other side: the figure we grade with has to be one the reader can find in the release, or we say where it came from.

## What
- `data/eps-basis.json` (0149) can't say this today, because it only tags the estimate's basis. Add a per-report entry type, or extend `data/settled-figures.json` (0139), so a settled report can carry `printed` (the release's diluted EPS) beside the graded ex-items pair. COST Q1 FY27: graded 4.93 vs the pre-report bar, printed 5.66, filing 0000909832-26-000181, with the release's three one-offs named.
- Where `printed` exists and differs from the graded actual, every surface that quotes the actual names both: the calendar row's drawer, the sheet's report card and Read ("$4.93 excluding one-time tax benefits and tariff refunds; Costco's release says $5.66 a share"), the history row's title or tooltip, `og:description` and the share card.
- The grade still uses the like-for-like pair. Never grade $5.66 against an ex-items estimate.

## Acceptance criteria
- [ ] Live `/api/ticker/COST`: the Read line that quotes $4.93 also says $5.66 and why the two differ; `og:description` for `/t/COST` contains "5.66".
- [ ] Live `/api/calendar?from=2026-12-10&to=2026-12-10`: the COST row carries the printed figure, and the day drawer at 390×844 shows it under the actual.
- [ ] `npm test` validates every `printed` entry: a filing accession, a source URL on sec.gov, and printed ≠ graded actual.
- [ ] Works at 390×844 and 1440×900 without wrapping the drawer's figure column.

## Test plan
Settled-figures validator unit test for the new field. A worker vitest with a COST-shaped report (feed 4.93 vs 5.0201, printed 5.66) asserting the Read, the share description and the calendar row field. An e2e on the recorded fixture day drawer at 390×844.

## Out of scope
Deriving ex-items figures ourselves. Back-filling other quarters (do that only where a release is checked by hand).
