---
id: 0170
title: Micron's history row says last quarter was $33.19 a share when Micron's release prints $33.42; settle it before Thursday's Dec 17 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-12
pr: 339
by: scout
---

## Why
Scout 2026-12-12 14:40 UTC. `/api/ticker/MU` (Dec 17 after the close, a $60B+ headline report) says in the Read: "versus $33.42 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter, in the report history, is $33.19: the two sources report different figures." The history row for 2026-09-30 carries `epsA` 33.19 (surprise +5.7%, "beaten 4 of 4" counts it). Micron's release for fiscal Q4 2026 ([Micron's Q4 FY26 release](https://finviz.com/news/397277/micron-technology-inc-reports-record-fiscal-fourth-quarter-and-full-year-2026-results)) prints non-GAAP diluted EPS **$33.42** (GAAP $32.87). **$33.19 is neither.** This is the same normalized-vendor-figure failure as AVGO (0161), COST (0162) and ORCL (0167). The sheet hedges in prose but the number a trader reads in the history is still wrong, and the Dec 17 chip, card and beat record will be graded against the same family of feeds.

## What
- Add MU's 2026-09-30 quarter (fiscal Q4 2026) to `data/settled-figures.json`: `eps` 33.42 (non-GAAP, the basis the consensus is set on), `est` the feed's pre-report bar (31.41 in the history today), the filing and exhibit from EDGAR (read the 8-K, don't copy a news site), `rev` from the income statement.
- Check the Jun 24, Mar 18 and Dec 17, 2025 rows against Micron's 8-Ks and settle any that aren't a printed figure.
- After Thursday's print, settle the Dec 17 report from its 8-K the same way.
- Once settled, the Read's "the two sources report different figures" sentence should not appear for MU (the figures agree).

## Acceptance criteria
- [ ] `/api/ticker/MU` `history` row 2026-09-30 has `epsA` 33.42, and no surface (history, Read, `og:description`) shows $33.19 as Micron's result.
- [ ] Every MU history row's actual is a figure Micron's own release prints, with the filing cited in `settled-figures.json` wherever the feed's value differs.
- [ ] On Dec 18, 8 cache-busted reads each of `/api/calendar?from=2026-12-14&to=2026-12-20` and `/api/ticker/MU`: one `eA`, one `eE`, one verdict on every read, and `eA` equals the release's non-GAAP EPS.
- [ ] Works at 390×844 and 1440×900 (history row and Read show the same figure).

## Test plan
`npm test` validates the new `settled-figures.json` entries (filing, basis, cents). A worker vitest: Nasdaq's history at 33.19 for Sep 30 and the settled entry at 33.42 make the history, beat record and Read use 33.42 and drop the "two sources" sentence.

## Out of scope
A sweep of other tickers (0171). The pre-report bar for Dec 17.

## Builder notes (2026-12-13)
Sep 30, 2026 (Q4 FY26) is settled from 8-K 0000723125-26-000018 ex. 99.1: non-GAAP diluted EPS **$33.42** (GAAP $32.87), revenue $54,229M, against the $31.41 bar this ticket names.

**The older three rows are open and need an operator decision on the bar.** Each is a vendor figure the 8-K doesn't print:

| Report | Nasdaq | 8-K GAAP | 8-K non-GAAP | Revenue | Filing | Nasdaq's bar |
|---|---|---|---|---|---|---|
| Jun 24, 2026 (Q3 FY26) | 24.89 | 24.67 | 25.11 | $41,456M | 0000723125-26-000013 | 20.98 |
| Mar 18, 2026 (Q2 FY26) | 12.08 | 12.07 | 12.20 | $23,860M | 0000723125-26-000004 | 8.64 |
| Dec 17, 2025 (Q1 FY26) | 4.61 | 4.60 | 4.78 | $13,643M | 0000723125-25-000044 | 3.67 |

No feed snapshot exists for them, and Nasdaq's bar is another vendor's basis (0167's lesson), so settling them waits for the operator to approve a bar. Dec 17, 2025 leaves Nasdaq's last 4 after this Thursday's report anyway. Settling the Dec 17, 2026 print from its 8-K is a follow-up for Dec 18.
