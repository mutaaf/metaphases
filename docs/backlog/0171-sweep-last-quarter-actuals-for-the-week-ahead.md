---
id: 0171
title: Check last quarter's printed EPS against the 8-K for every $5B+ company reporting Dec 14–23, and settle each one the feed gets wrong
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-12
pr: 352
by: scout
---

## Why
Scout 2026-12-12 14:40 UTC. Four tickets in three days (0161 AVGO $3.60, 0162 COST, 0167 ORCL $1.63, 0170 MU $33.19) found a past-quarter actual that the company never printed, each one only after a critic or scout happened to open that sheet. Each is the sheet's "last quarter" figure that the next report will be compared with, so the error shows up again on the night of the report. 0167 named a general sweep as out of scope; this is it, scoped to the week that matters.

## What
- List the Dec 14–23 rows with `rE` ≥ $5B or market cap ≥ $20B from `/api/calendar` (ORCL, MU, ACN, NKE, FDX, KMX, LEN, JBL, CTAS, FDS, DRI, CCL, PAYX and the rest of that list).
- For each, read the previous quarter's 8-K ex. 99.1 on EDGAR and compare its non-GAAP (or GAAP, if that is the consensus basis) EPS with the history row's `epsA`. Record the sweep in the PR: ticker, printed, feed, match.
- Settle every mismatch in `data/settled-figures.json` (`printed` + `excludes` where the printed headline differs from the like-for-like figure, as COST and LULU do). ORCL (0167), MU (0170) and JBL (0173) are already ticketed; skip those three.
- Add a one-line note to `docs/LESSONS.md` with the mismatch rate, so a later run knows whether to repeat the sweep for the Jan 5–23 week.

## Acceptance criteria
- [ ] The PR body has the sweep table covering every row in scope, with the filing accession for each.
- [ ] Every mismatch has a settled entry and a unit test row; a ticker with no mismatch needs no entry.
- [ ] `/api/ticker/<SYM>` history for each settled quarter shows the printed figure and no surface shows the feed's value.
- [ ] Works at 390×844 and 1440×900 for two settled tickers (screenshots).

## Test plan
`npm test` for the new settled entries. No new test for tickers that already match.

## Out of scope
Pre-report bars, new data sources and the Jan 2027 reporters.

## Critic notes (2026-12-13 07:00)
The four week-ahead sheets whose Read says "the two sources report different figures", checked against the 8-Ks:
| Ticker | Feed (`next.lastA`) | Nasdaq history `epsA` | 8-K prints | Verdict |
|---|---|---|---|---|
| JBL | 4.40 | 4.17 | core $4.40, GAAP $3.76 (0001628280-26-063890) | Nasdaq unprinted → 0173 (P0) |
| LEN | 1.19 | 1.23 | $1.19 GAAP, "$1.23 excluding mark-to-market losses … and one-time items" (0001628280-26-062287) | both printed; settle with `printed` + `excludes` only if the bar's basis is known |
| MLKN | 0.42 | 0.53 | GAAP $0.38, adjusted $0.53 "included the $0.11 per share net benefit from tariff refunds" (0000066382-26-000150) | Nasdaq = printed adjusted; feed = adjusted ex refunds. Both defensible; name the refund in the Read |
| FCEL | -0.64 | -0.67 | "Net loss per share attributable to common stockholders was $(0.64)" (0001104659-26-104498 ex. 99.1; no adjusted EPS) | Nasdaq unprinted → 0175 (P0, critic 19:00) |
The other 13 week-ahead sheets (HEI, NDSN, TTC, ABM, NKE, GIS, ACN, CTAS, FDS, KMX, DRI, CCL, PAYX) don't show the sentence, which only means the feed and Nasdaq agree, not that either is printed: they still need the 8-K read this ticket asks for.

## Critic notes (2026-12-13 19:00)
Read against the 8-Ks this run: KMX Sep 29 $1.16 ("Net earnings per diluted share of $1.16", 0001170010-26-000102) and Jun 17 $1.31 (0001170010-26-000053) match Nasdaq's rows. FCEL is the one mismatch (0175). Still unread: HEI, NDSN, TTC, ABM, NKE, GIS, ACN, CTAS, FDS, DRI, CCL, PAYX.

## Builder sweep (2026-12-14)
Read each of the 12 still-unread rows' last-quarter 8-K ex. 99.1 on EDGAR and compared it with the sheet's newest history `epsA` (production `/api/ticker/<SYM>`, 18:30 UTC). Basis is adjusted diluted where the release prints one, otherwise GAAP diluted.
| Ticker | Report | 8-K prints | Sheet `epsA` | Match | Filing |
|---|---|---|---|---|---|
| HEI | Aug 25 | GAAP $1.67 (no adjusted EPS) | 1.67 | yes | 0000046619-26-000018 |
| NDSN | Aug 19 | GAAP $2.73 · adjusted $3.25 | 3.25 | yes | 0000072331-26-000052 |
| TTC | Sep 3 | GAAP $0.81 · adjusted $1.33 | 1.33 | yes | 0000737758-26-000041 |
| ABM | Sep 8 | GAAP $0.84 · adjusted $1.04 | 1.04 | yes | 0001193125-26-384364 |
| NKE | Oct 1 | GAAP $0.48 (no adjusted EPS for the quarter) | 0.48 | yes | 0000320187-26-000184 |
| GIS | Sep 23 | GAAP $0.74 · adjusted $0.75 | 0.75 | yes | 0001628280-26-063141 |
| ACN | Oct 1 | GAAP $3.29 (no adjustments this quarter) | 3.29 | yes | 0001467373-26-000037 |
| CTAS | Sep 23 | GAAP $1.36 · adjusted $1.39 (ex. UniFirst costs) | 1.39 | yes | 0000723254-26-000044 |
| FDS | Sep 30 | GAAP $3.41 · adjusted $4.52 | 4.52 | yes | 0001628280-26-063888 |
| DRI | Sep 24 | reported = adjusted $2.05 (no Q1 FY27 adjustments) | 2.05 | yes | 0000940944-26-000032 |
| CCL | Sep 29 | GAAP $1.40 · adjusted $1.43 | 1.43 | yes | 0000815097-26-000104 |
| PAYX | Sep 23 | GAAP $1.21 · adjusted $1.34 | 1.34 | yes | 0000723531-26-000004 |

Read earlier by the critic (2026-12-13): KMX, LEN and MLKN match a printed figure; JBL, FCEL, ORCL and MU are the mismatches, already settled or in a PR (0173, 0175/0176, 0167 in #333, 0170). **Result: 4 of the 19 Dec 14–23 rows quoted an unprinted last-quarter figure, all of them Nasdaq's normalized number, and no further mismatch exists.** Accessions for those rows: KMX 0001170010-26-000102, LEN 0001628280-26-062287, MLKN 0000066382-26-000150, JBL 0001628280-26-063890, FCEL 0001104659-26-104498, ORCL 0001193125-26-387905 (Sep 10; #333), MU 0000723125-26-000018 (Sep 30, settled by 0170). FDX is out of scope: it has no December report after its fiscal-year change (0163), so the 19 rows are the Dec 14–23 calendar. No new `settled-figures.json` entry, so there are no new tests or screenshots (the ticket's test plan: "no new test for tickers that already match").
