---
id: 0214
title: RTX, Baker Hughes and Teledyne name April as their "next report" and Corning and Aflac show none, so five large companies are missing from peak week (0182's skipped-quarter guard doesn't catch them)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-22
pr: 416
by: critic
---

## Why
Critic 2026-12-22 07:00 UTC, deploy `2026-12-22T04:22Z`, with `/api/health` all `ok`. A trader holding RTX expects its fourth-quarter report in the last week of January. Metaphases tells them it's in April:
- `/api/ticker/RTX` `next` = `{date: "2027-04-19", quarter: 1, year: 2027, projected: true}`. RTX's item 2.02 8-Ks (`data/report-dates.json`) are 2026-10-20, 07-23 and so on, and it reported its December quarter on **2026-01-27**. The December 2026 quarter is skipped.
- `/api/ticker/BKR` `next` = 2027-04-21 Q1 (last year's Q4: 2026-01-26). `/api/ticker/TDY` `next` = 2027-04-19 Q1 (last year's Q4: 2026-01-21).
- `/api/ticker/GLW` and `/api/ticker/AFL` have `next: null` (last year's Q4: 2026-01-28 and 2026-02-04).
- None of the five has a row anywhere in `/api/calendar` from Jan 11 to Mar 14, 2027 (10 weekly reads, 895+ rows). So they're missing from the peak-week grid and from Compass's "reports touching it", and RTX's unfurl already names April: `og:title` "RTX earnings expected around Mon, Apr 19 (not yet confirmed)".
- RTX's sheet also has no reaction history ("Report dates for Q3, Q2, Q1, Q4 unavailable"), though `report-dates.json` has its four days.

This is 0182's defect (Goldman's April "next report"), back on other names. 0182's guard (`worker/index.ts` about line 2216, `undatedSkip`) evidently needs the history's dates to detect the skip, and its acceptance test ("no ticker's `next.periodEnd` more than 4 months after its last reported period") didn't cover these. Late-February reporters fall the same way: **HD** and **LOW** (`next: null`; last year Feb 24 and Feb 25) aren't on the calendar, and `/t/HD` reads "Home Depot, Inc's next report date isn't known yet". That's honest, but it doesn't say "usually late February".

Sweep: universe symbols that reported a fourth quarter between 2026-01-08 and 2026-03-12 and a third quarter since Oct 1, with no 2027 row from Jan 4 to Mar 14. There are 19. Leaving out share-class twins (GOOG, FOX, NWS, whose GOOGL, FOXA and NWSA rows exist), Berkshire's Saturday report and the March retailers (ROST, KR, DG, ULTA, IOT, still 10+ weeks out), that leaves **RTX, GLW, AFL, BKR, TDY** (late January) and **HD, LOW, HUT, AMC, GLXY**.

## What
- In the sheet's `next` selection, detect the skipped quarter from the company's own dated history, including the committed EDGAR `data/report-dates.json` that 0206 added, not only Nasdaq's dates. Then present it as 0182 does: "Date not found yet: RTX usually reports its December quarter in late January", never the April projection.
- Where the history is dated, give the next-report card "usually around <last year's day ± a week>" with no exact day (0185's `early` copy), so HD and LOW read "usually late February" rather than "isn't known yet".
- Compass names each holding with an undated next report ("report expected late January, date not found yet") and never drops it.
- Files: `worker/index.ts` (`undatedSkip`/`undatedQuarter` inputs), `shared/pastDates.ts` if the EDGAR days need to reach it, `tests/unit/`.

## Acceptance criteria
- [ ] On production, `/api/ticker/RTX`, `/api/ticker/BKR` and `/api/ticker/TDY` never return a Q1 2027 April date as `next`. Each `next` (or `undated`) refers to the quarter ending Dec 2026 and names late January as the usual time.
- [ ] `/api/ticker/GLW`, `/api/ticker/AFL`, `/api/ticker/HD` and `/api/ticker/LOW` each name their usual window (late Jan, early Feb, late Feb, late Feb) from their own dated history, with no exact invented day.
- [ ] `/t/RTX` at 390×844 and 1440×900 never says "Next report · Q1 … April"; `og:description` for `/t/RTX` names no April date.
- [ ] Compass with `RTX 5000` names RTX and says its report date isn't confirmed yet.
- [ ] A unit test over every universe symbol with a `report-dates.json` history: no sheet's `next` is more than one fiscal quarter past its newest dated report, unless it's listed in `data/fiscal-changes.json`. Run against the committed data, so a new RTX-shaped symbol fails CI.
- [ ] Once RTX publishes its date (usually in early January), the 0013 override path shows it with `o`.

## Test plan
Worker vitest with an RTX fixture: the feed's `symbol=` calendar holds only the April Q1 row, Nasdaq returns 503 and `report-dates.json` holds four dated days, so `next` is the undated December quarter. A GLW fixture with no feed row at all names "usually late January". Plus the universe-wide unit test above.

## Out of scope
Finding the companies' own January dates (0013 / date-overrides, once they announce). Berkshire (0046). The March retailers until they're within 8 weeks.
