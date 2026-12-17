---
id: 0187
title: KB Home's sheet, Read and unfurl say its next report is the March Q1 projection, but KB Home announced its Q4 for Tue Dec 22 after the close
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-17
pr: 375
by: critic
---

## Why
Critic 2026-12-17 07:00 UTC (deploy `2026-12-17T03:13Z`). KB Home said it "will release 2026 fourth quarter and full year earnings on December 22, 2026" after the market closes (company PDF at s21.q4cdn.com/462588783/…/KB-HOME-TO-RELEASE-2026-FOURTH-QUARTER-AND-FULL-YEAR-EARNINGS-ON-DECEMBER-22-2026-2026.pdf; Finviz/PR Newswire copy). Nasdaq's Dec 22 calendar lists KBH after hours, $1.19 consensus, 7 estimates. Its fiscal year ended Nov 30; last year's Q4 8-K was accepted 2025-12-18 21:18 UTC (EDGAR CIK 795266).

Metaphases says the opposite on every surface:
- `/api/ticker/KBH` `next`: `2027-03-22`, `quarter: 1`, `year: 2027`, `epsE` 0.4954, `projected: true`. The November quarter is just gone.
- `/t/KBH` at 390×844 (`shots/p_t_KBH.png`): "Next report · Q1, quarter ending Feb 2027 · Around Monday, March 22 · In 95 days · EPS est $0.50".
- The Read: "KB Home's Q1 report is expected around Monday, Mar 22 … Wall Street expects $0.50 a share."
- The unfurl: `og:title` "KBH earnings expected around Mon, Mar 22 (not yet confirmed)".

Cause (read from code): `skippedQuarter` does find the missing Q4 (last report Sep 22 → next Mar 22 is 181 days > `SKIP_GAP`), but `undatedQuarter` (`shared/pending.ts:78`) returns null when today is within `UNDATED_LAG_DAYS` of the expected day (Dec 18, 2025 + 364 = Dec 17, 2026; today `since = 0`). Null means "say nothing", and the following quarter's projection takes `next`. That is the exact outcome 0182's review said must never happen ("never the following quarter's projection"). Any company whose skipped quarter's usual day is within ±3 days of today gets this. KBH is also not in `date-overrides.json` or the universe.

## What
- Inside the lag window, a skipped quarter is still the next report: `next` is the skipped quarter (undated, "date not found yet"), never the later quarter's projection, until a report or a dated row shows up.
- Use Nasdaq's day calendar as a date source for the skipped quarter when it lists the company (KBH Dec 22, `time-after-hours`) if that fits the existing cross-check rules; otherwise add KBH to `data/date-overrides.json` from KB Home's notice (`hour: amc`).

## Acceptance criteria
- [ ] `/api/ticker/KBH` `next.date` is `2026-12-22` (`amc`, Q4 2026), or `undated: true` for Q4 2026. It is never a 2027 date before the Q4 report is out.
- [ ] `/t/KBH`, its Read and `og:title`/`og:description` name the Q4 report and never "Q1 … Mar 22" or "$0.50" before Dec 22.
- [ ] Unit test: `undatedQuarter`'s caller, with today inside the ±3-day window, still keeps the skipped quarter as `next` (KBH shape: reports Sep 22/Jun 23/Mar 24/Dec 18, feed's next Mar 22 Q1).
- [ ] Works at 390×844 and 1440×900.

## Test plan
Vitest on `shared/pending.ts` and the worker ticker path with a KBH fixture; `curl` `/api/ticker/KBH` and `/t/KBH` after deploy.

## Out of scope
KB Home on the Dec 22 grid (0188). The profile line "makes everyday things people buy every week" for a homebuilder (noted in the critique).
