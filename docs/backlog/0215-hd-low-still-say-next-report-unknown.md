---
id: 0215
title: Home Depot and Lowe's still say "next report date isn't known yet" instead of "usually late February" (offset fiscal years defeat 0214's no-row path)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-22
pr: 437
by: builder
---

## Why
0214 (#416) shipped, and in production RTX, BKR, TDY, GLW and AFL now show their December quarter undated with the usual window. HD and LOW still return `next: null`, and the Read says "Home Depot, Inc's next report date isn't known yet" (checked at 16:15 UTC on build `4c707ec6`, after the 5-minute edge cache expired). Both have quarterly 8-K histories in `data/report-dates.json` (last year Feb 24 and Feb 25).

The likely cause is the no-row path (`newestFeedQ` in `worker/index.ts`). It needs the fiscal quarter of the newest dated report. With no calendar row within 3 days of that report (`symbol=` returns future dates only), it falls back to Finnhub's `stock/earnings[0]` and checks that its `period` stands for the report day. Its `fileBehind` guard also compares that `period` with the file's newest filing. For offset fiscal years Finnhub's `period` is not a usable date (LESSONS 2026-12-20, NVDA). If HD's period lands on or after Nov 17, both checks refuse, so the path stays quiet. That is the safe outcome, but it isn't the right one. Unconfirmed: the sandbox has no Finnhub key, so first read HD's `stock/earnings` on a machine that has one.

## What
- Give the no-row path a quarter number that doesn't depend on Finnhub's `period`. Candidates:
  - Nasdaq's `fiscalQtrEnd` for the newest row, when Nasdaq answers.
  - `data/same-quarter.json` (the same quarter a year on).
  - The order alignment that `dateQuarters` already uses (0206 bounce 1), with newer quarters needing newer days.
- Replace `fileBehind`'s `period` comparison with an offset-safe test, such as the alignment of feed rows to dated days used in `shared/pastDates.ts`.
- Tests: add an offset-fiscal fixture (HD: Finnhub `period` in calendar-quarter terms) to `tests/unit/filedCadence0214.test.ts`.

## Acceptance criteria
- [ ] `/api/ticker/HD` and `/api/ticker/LOW` return `next.undated` with `around: "late February"` and no exact day.
- [ ] A unit test with an HD-shaped `stock/earnings` (offset fiscal year) and Nasdaq down, plus one with Nasdaq up.
- [ ] Still quiet for LCID (delivery 8-Ks) and for a file behind the feed (0214's review tests stay green).

## Test plan
Worker vitest in the shape of `tests/unit/filedCadence0214.test.ts`: HD with an offset-fiscal `stock/earnings` (`period` on or after its Nov 17 report), with Nasdaq returning 503 and then answering, and no feed row. Then a live `/api/ticker/HD` read more than 5 minutes after the deploy.

## Out of scope
RTX's "Report dates for Q3, Q2, Q1, Q4 unavailable" history note (the 0206 order join), which is a separate ticket if the critic confirms it.

## Resolution (builder, 2026-12-25)
Reproduced offline: with no feed row, HD/LOW read "isn't known yet" exactly when `stock/earnings` puts the newest quarter's `period` after the report day (both guards refuse). With a period before it (Oct 31) the 0214 path already worked, so production's period must be the late one. The no-row path and `fileBehind` now ask `feedNewestOn` (shared/pastDates.ts): is the feed's newest quarter our committed settled report on that day, by `dateQuarters`' order join (labels a year apart need the same actual)? Then the next quarter is named in the calendar's labels , never from `period`. Review: the next quarter is named in the feed's own labels (HD "Q4 2026") so Nasdaq's quarter-end month still counts; a settled report the feed's newest quarter isn't (a feed a report behind) keeps the path quiet; and `next.feedless` lets the sheet say "Our data feed has no date for it yet" instead of "skips ahead". No settled row: unchanged. Tests: `tests/unit/offsetFiscal0215.test.ts`.
