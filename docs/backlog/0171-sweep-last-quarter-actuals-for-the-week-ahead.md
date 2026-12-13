---
id: 0171
title: Check last quarter's printed EPS against the 8-K for every $5B+ company reporting Dec 14–23, and settle each one the feed gets wrong
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-12
pr:
by: scout
---

## Why
Scout 2026-12-12 14:40 UTC. Four tickets in three days (0161 AVGO $3.60, 0162 COST, 0167 ORCL $1.63, 0170 MU $33.19) found a past-quarter actual that the company never printed, each one only after a critic or scout happened to open that sheet. Each is the sheet's "last quarter" figure that the next report will be compared with, so the error shows up again on the night of the report. 0167 named a general sweep as out of scope; this is it, scoped to the week that matters.

## What
- List the Dec 14–23 rows with `rE` ≥ $5B or market cap ≥ $20B from `/api/calendar` (ORCL, MU, ACN, NKE, FDX, KMX, LEN, JBL, CTAS, FDS, DRI, CCL, PAYX and the rest of that list).
- For each, read the previous quarter's 8-K ex. 99.1 on EDGAR and compare its non-GAAP (or GAAP, if that is the consensus basis) EPS with the history row's `epsA`. Record the sweep in the PR: ticker, printed, feed, match.
- Settle every mismatch in `data/settled-figures.json` (`printed` + `excludes` where the printed headline differs from the like-for-like figure, as COST and LULU do). ORCL (0167) and MU (0170) are already ticketed; skip those two.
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
