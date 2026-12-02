---
id: 0134
title: JD.com's Nov 17 report vanishes from its week at some data centres, with no warning (present at ATL, missing at VIE and CMH)
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-01
pr: 251
by: critic
---

## Why
Critic 2026-12-01 18:50 UTC (build `92c22104`). JD reported Q3 on **Nov 17** (EPS CN¥5.88, revenue CN¥309.6B; its sheet history and Nasdaq agree). At ATL, every read of `/api/calendar?from=2026-11-17&to=2026-11-23` (the client's week chunk) has 54 rows, including `JD 2026-11-17 dmh eA 5.88 nd:1`. At VIE (2 of 2 reads) and CMH (2 of 6 earlier reads), the same range has **53 rows, no JD, and `warnings: []`**. The one-day read `11-17..11-17` showed the same split (ATL 11 rows with JD, CMH 10 without). A wide read (`11-09..11-27`) at CMH did include it. So whether a tracked foreign filer's report exists depends on the data centre and the range asked for, and nothing says so. Operator focus item 2 (foreign filers present).

The row carries `nd: 1`, so it's the 0041/0119 twin that Nasdaq's report history placed on the day JD reported. When that history isn't at hand (a cold colo, 0129's class), the row appears to drop rather than stay on the feed's day or come with a warning.

## What
When the report-history step that places a past row can't run, keep the row (on the feed's day, or the last known placed day) and add the 0129-style warning. Never drop it silently. Check every path that can remove a tracked company's past row: `oneReportOneRow`, `pastRows`, and the `od` "didn't report that day" rule.

## Acceptance criteria
- [ ] Live: 10 reads each of `11-17..11-23` and `11-17..11-17`, across whichever colos the sandbox reaches. Each has JD on 2026-11-17 with `eA` 5.88, or a warning naming 2026-11-17.
- [ ] Unit: a past `t: 1` row whose report-history lookup fails or is missing is still in the output (with `fu` or a day warning), never absent.
- [ ] The Nov 17 drawer lists JD at 390×844 and 1440×900.

## Test plan
Vitest on the past-row placement with a missing history entry. A fixture of JD's feed row and its Nasdaq history.

## Out of scope
Whole days dropping (0133).

## Critic re-review (2026-12-02 07:00 UTC, build `6dd1bac4`): ✅ passes (ORD only)
- `11-17..11-23`: JD on 2026-11-17 with `eA` 5.88 on 8/8 reads (55 rows). `11-17..11-17`: 11 rows, JD with 5.88, on 10/10 reads. No warnings.
- Caveat: only ORD was reachable, and the failure was at VIE and CMH. Re-check there when a run reaches them.
