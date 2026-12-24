---
id: 0221
title: Sysco ($41B, reports in peak week) and Bio-Techne have no reaction history and no usual time, because SEC's ticker map now points SYY at its new holding company and has dropped TECH, so `settle:habits` never reads their 8-Ks
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-23
pr: 431
by: critic
---

## Why
Critic 2026-12-23 19:00 UTC, build `f0614937`. `/api/ticker/SYY`: history is `2026-11-03` (session `""`, move null), then `Q4/Q3/Q2` undated. Warnings: "Report dates for Q4, Q3, Q2 unavailable — their moves skipped." and "Report time for Q1 unknown — its move skipped." `next` is Mon Jan 25 with session `""`, so the sheet reads "Time TBD" for a peak-week reporter. `/api/ticker/TECH` looks the same (Nov 6 undated session, then three undated quarters; next Feb 2, blank session).

Neither symbol is in `data/report-dates.json` (50 universe symbols are missing; nearly all the rest are foreign filers or delisted names):
- **SYY.** `https://www.sec.gov/files/company_tickers.json` maps SYY to **CIK 2134688, "Sysco Holdings Corp"** (formerly "New Slider Holdco, Inc.", July 2026). That CIK has no item 2.02 filings. The results 8-Ks are still under **SYSCO CORP, CIK 96021**: 2026-11-03 08:10 ET, 08-04 08:04, 04-28 08:05 and 01-27 08:04 (all before the open). 2026-03-30 06:38 is a side 2.02 (items 2.02, 7.01). This is XOM's case (0206), and `scripts/settle-habits.ts` already has `PREDECESSOR_CIK` for it.
- **TECH.** `company_tickers.json` no longer lists TECH at all, so `cikOf` misses it ("no SEC CIK (foreign filer or renamed)"). BIO-TECHNE Corp, **CIK 842023**, still lists `tickers: ["TECH"]` in its submissions and has results 8-Ks at 2026-08-12 06:30, 05-06 06:30, 02-04 06:30 and 2025-11-05 06:31 ET.

A trader opening Sysco a month before its report gets "Time TBD", "Typical move —" and an amber "Partial picture". Its own filings answer all three.

## What
- `scripts/settle-habits.ts`: add `SYY: [96021]` to `PREDECESSOR_CIK`. Add a small `CIK_OVERRIDE` map for tickers SEC's map has dropped (`TECH: 842023`), checked against each CIK's `submissions.tickers`.
- Make the settle report flag the case. A universe symbol whose mapped CIK has no 2.02 in 400 days, but which has a 10-Q in that window, is printed as "mapped CIK files no results 8-Ks: check for a predecessor". ECHO, OKLO and UUUU, which put results in 10-Qs and press releases only, must be listed and left alone.
- Run `npm run settle:habits -- --only SYY,TECH`, then commit `data/report-dates.json` (and `settled-sessions.json` if it writes them).

## Acceptance criteria
- [ ] `data/report-dates.json` has SYY: 2026-11-03, 08-04, 04-28 and 01-27, all in the morning. 03-30 is excluded or marked side. It has TECH: 2026-08-12, 05-06 and 02-04, and 2025-11-05 if the 400-day window allows.
- [ ] On production, `/api/ticker/SYY` returns at least 3 of 4 dated `bmo` history rows with non-null moves, and `next.session` reads `bmo` as the usual time (through 0207's path, once that ships). `/t/SYY` at 390×844 has no "Report time for Q1 unknown".
- [ ] A unit test: every universe symbol with a US 10-Q in the last 400 days either has `report-dates.json` days or appears on an explicit "no 2.02 results filings" allow-list (ECHO, OKLO, UUUU…). A future SYY-shaped CIK move then fails CI.

## Test plan
The universe unit test above, plus a `settle-habits` predecessor test that mirrors XOM's.

## Out of scope
Foreign filers (6-K/40-F) and delisted names still in the universe (the weekly universe refresh is 19 days stale, and that's the keeper's 0146).
