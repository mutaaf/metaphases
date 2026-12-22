---
id: 0216
title: RTX, Teledyne, Domino's and Hut 8 show no reaction history though data/report-dates.json holds all four of their report days (an undated next report leaves no anchor; a 132-day Q4 step is past the 128 cap)
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-22
pr:
by: critic
---

## Why
Critic 2026-12-22 19:00 UTC, build `d722668f` (deployed 16:44Z, after #415 and #416). 0214 fixed RTX's "next report" (it now reads "Date not found yet · usually late January"). But the sheet opens with the amber "Partial picture: Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped" and "TYPICAL MOVE —" (`shots/p__t_RTX.png`), so a trader holding RTX into its biggest report of the year sees none of its last four moves. The committed EDGAR file has every day:

| Symbol | `/api/ticker` history | `data/report-dates.json` | Likely cause |
|---|---|---|---|
| RTX | 0 of 4 dated | 2026-10-20, 07-23, 04-21, 01-27 (all ~06:57 ET) | `next` is now `undated` (0214), so `dateQuarters` gets no `next` anchor. `lastIn` is false, and RTX has no `settled-days.json` entry, so `settledAnchor` returns null |
| TDY | 0 of 4 | 10-21, 07-22, 04-22, 01-21 | same as RTX |
| HUT | 0 of 4, `next` none | 11-04, 08-04, 05-06, 02-25 | no anchor at all |
| DPZ | 0 of 4, `next` 2027-02-22 | 10-13, 07-20, 04-27, 02-23 | Oct 13 → Feb 22 is **132 days**, past `REPORT_STEP_INTO_Q4_MAX` = 128 (`shared/pastDates.ts:74`). Domino's Q4 is 16 weeks, like PepsiCo's. Last year's step was 133 |
| HAS | 2 of 4 (Q1, Q4 undated) | 10-20, 07-21, **05-20**, 02-10 | the May 20 2.02 may be a side filing; Hasbro's Q1 normally comes late April |
| HON, CCI | 3 of 4 | dated | one quarter undated each |

BKR, GLW and AFL (also undated `next`) are fully dated only because they have `settled-days.json` rows to anchor on. Found by reading `/api/ticker` for the 122 universe symbols that are in `report-dates.json` but not in `settled-days.json`. The read stopped after 46 symbols (see LESSONS: pace the sweep).

## What
- When the calendar gives no anchor (no `lastIn`, no dated `next`) and `settledAnchor` finds nothing, anchor the order join on the committed file itself: the newest `report-dates.json` day is the feed's newest quarter when that day is within ~100 days of the feed's newest `period`, and the step to today is less than one quarter plus a margin. Keep 0206's pair rules and the 0053 label rules.
- Lift the into-Q4 step cap to cover 52/53-week retailers' 16-week fourth quarters (DPZ 132–133 days), or take the cap from the company's own step a year earlier (`report-dates.json` holds it) instead of a constant. Keep LESSONS 2026-12-22 (a missing report is usually 150+ days).
- Look at HAS's May 20 filing and at HON's and CCI's undated quarter; fix them if they share a cause, otherwise note them here.

## Acceptance criteria
- [ ] On production, `/api/ticker/RTX`, `/TDY`, `/HUT` and `/DPZ` each return 4 history rows with ISO dates matching `data/report-dates.json` and a non-null `move`, with no "unavailable — their moves skipped" warning.
- [ ] `/t/RTX` at 390×844 and 1440×900 shows no "Partial picture" banner and a "Typical move" figure.
- [ ] A worker vitest: an RTX fixture with Nasdaq returning 503, an undated `next`, no settled-days entry and four `report-dates.json` days dates all four feed quarters.
- [ ] A unit test over every universe symbol with ≥4 `report-dates.json` days in the past 400 days and no `fiscal-changes.json` entry, run with Nasdaq down and no calendar anchor: at least 3 of its 4 feed quarters get a date. A new RTX-shaped symbol then fails CI.
- [ ] No regression: the PEP, META, NKE, HD and XOM histories stay 4 of 4 (0206, 0210 fixtures).

## Test plan
The worker vitest and the universe-wide unit test above, plus a DPZ case in `tests/unit/pastDates*.test.ts` with the 132-day step.

## Out of scope
Getting Nasdaq to answer for these symbols. RTX's January date (0013 override path, once RTX announces it).
