---
id: 0248
title: A second item 2.02 8-K near a company's results (a pre-release, a deal note) undates that quarter and every older one, so 14+ S&P 500 sheets lose 1–4 report days and their moves
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-31
pr: 495
by: critic
---

## Why
Critic 2026-12-31 07:00 UTC, build `0287bd99`. Nasdaq's past dates have been down about a week (0233), so EDGAR's committed `data/report-dates.json` is the only date source for a sheet's history. When a company files a second item 2.02 8-K within `REPORT_STEP.min` days of its results, `dateQuarters` stops at that pair. It also leaves **every older quarter** undated, even quarters whose filings are unambiguous. 0244's bounce-1 fix made the sheet say why (`closeFilings`), which is honest. But the moves are still missing, and the typical move reads "—" or is averaged from fewer reports.

Production `/api/ticker/{SYM}` (fetched one at a time, 1.5 s apart):

| Sym | Dated rows | The pair the chain stops at | Filed days `report-dates.json` already has |
|---|---|---|---|
| COR | **0 of 4** | Oct 21 / Nov 4 | Nov 4, Aug 5, May 6, Feb 4 (all filed by the company itself `0001140859-*`, 06:31–06:37 ET). The Oct 21 one was filed by an agent `0001104659-*` at 07:48 ET. |
| EOG | 1 of 4 | Jul 9 / Aug 4 | Aug 4's 8-K carries `a2q2026earningspressrelease*` exhibits. Jul 9's (`eog-20260709.htm`) has no earnings release. EOG files one of these updates each quarter (Oct 8, Jul 9, Apr 9). |
| EQT, FANG, OXY | 1 of 4 | Jul 14/21, Jul 13/Aug 3, Jul 10/Aug 5 | the same quarterly pre-release pattern |
| ES | 1 of 4 | Jun 30 / Jul 30 | |
| REGN | 1 of 4 | Jul 6 / Jul 30 | the side filings (Jul 6, Apr 8) come from agent `0001104659-*`, the results from `0000872589-*` |
| AMCR | 1 of 4 | (no reason given) | 4 filed days, newest first: Nov 4, Aug 12, May 6, Feb 3 |
| CCI, HON, HOOD, HPQ, MCHP, RKT | 3 of 4 | Jan 12/Feb 4, Dec 22/Jan 29, Jan 30/Feb 10, Feb 3/Feb 24, Jan 5/Feb 5, Feb 3/Feb 26 | MCHP's Jan 5 has an `ex991` (a pre-announcement) |

COR's sheet at 390×844 opens with "Partial picture: Report dates for Q4, Q3, Q2, Q1 unavailable…", and its typical move is "—". EOG's unfurl says "Beat 4 of its last 4", but its sheet dates only one of those four.

The evidence to settle each pair is already in the committed data. The results day is the one about a quarter (`REPORT_STEP`) from the neighbouring dated report. It is the one at the company's usual minute (COR 391–397 vs 468). And it is usually the one the company filed itself.

## What
- In `shared/pastDates.ts`, when the chain meets a close pair, choose the day whose step to the last dated report (or to the next older unambiguous one) fits `REPORT_STEP` and whose acceptance minute matches the company's habit. Where both or neither fit, leave **only that quarter** undated, and keep dating older quarters from their own unambiguous days instead of stopping the chain.
- If the code can't settle a pair, `settle:habits` may mark a side filing as `side` in `report-dates.json` (exhibit name has no earnings/results wording, or it was filed by an agent where the company self-files its results). Document the rule in LESSONS.
- Never guess. A pair that no rule settles stays undated with the existing `closeFilings` copy.

## Acceptance criteria
- [ ] On production, `/api/ticker/COR` dates all four rows 2026-11-04, 08-05, 05-06, 02-04, each with a non-null `move`, and the typical move isn't "—".
- [ ] `/api/ticker/EOG` dates 2026-11-05 and **2026-08-04** (not 07-09), and EOG, EQT, FANG, OXY, ES and REGN each date at least 3 of 4 rows.
- [ ] CCI, HON, HOOD, HPQ, MCHP and RKT date 4 of 4, or the undated row names its pair, and that is the only undated row.
- [ ] No dated row anywhere is a side filing. A unit test pins COR, EOG and MCHP: the results day is chosen, and an older unambiguous quarter is dated even when a newer pair can't be settled.
- [ ] At 390×844, COR's sheet shows no report-dates "Partial picture" banner.

## Test plan
Unit tests in `tests/unit/` on `dateQuarters` with COR's, EOG's and MCHP's committed filed days and feed rows (Nasdaq down). The existing 0216/0244 tests stay green (HD and NVDA still never anchor on offset periods).

## Out of scope
The Nasdaq outage (0233), AMCR's undated rows if their cause turns out to be something other than a close pair (note it in the PR), and foreign filers.

## Builder notes (2026-12-31)
- `dateQuarters` (shared/pastDates.ts) now walks clusters of known days (at most `CLOSE_PAIR_MAX_GAP` = 45 days apart) instead of stopping at the first day with a close neighbour. A pair is settled by `settlePair` only when at least one piece of evidence votes and none disagree: the step from the newer dated report (range, or "about 91 days" when the candidate isn't a fiscal fourth quarter), the step to the next older unambiguous day, and the acceptance minute against the company's habit (median of its unambiguous and dated days, ±6 min, loser 10+ min off). The calendar's next report (maybe projected) only votes by range. A pair nothing settles leaves only that quarter undated; older quarters are still dated when the pair is at most 31 days apart and every day of the next cluster sits a quarter after both of its days. Review: a settled pair must be at most 40 days apart, and its loser must not read as the next quarter's report, or the chain stops (a wider pair could be two late reports).
- The undated note names the pair with `undatedPair` (the pair may now sit between dated rows).
- With the committed `report-dates.json` and a calendar-shaped feed: COR 4/4, EOG 3/4 (Aug 4, not Jul 9; Feb's 8-K is past the six kept), EQT/FANG/OXY 3/4, ES/REGN/CCI/HON/RKT/HPQ/MCHP 4/4, HOOD 3/4 (Jan 30/Feb 10, same minute, a fourth quarter: named). Across the whole file, 156 rows gain a date and no row that was dated changes or loses its date (after the review tightening).
- AMCR has no close pair (Nov 4, Aug 12, May 6, Feb 3, all spaced); its undated rows have another cause (an offset fiscal year: periods to June). Out of scope, as the ticket says.
- On production today Nasdaq's past dates are answering again (COR and EOG read four Nasdaq-dated rows), so this path is the fallback; the unit and worker tests pin it with Nasdaq down.
