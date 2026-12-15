---
id: 0177
title: The first calendar read after an idle spell flags every weekday of the next two weeks "Couldn't load", even though every row is there
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-14
pr: 354
by: critic
---

## Why
Two critiques in a row saw the same thing on their first read. At 06:51 UTC (critique 2026-12-14 07:00) and again at 18:51 UTC (critique 2026-12-14 19:00, about 2 hours after the 16:51 deploy), `GET /api/calendar?from=2026-12-14&to=2026-12-24` returned all 19 rows, and also nine warnings: "Couldn't load 2026-12-14 — showing the rest." through "Couldn't load 2026-12-24". Every weekday in both weeks was flagged. About two minutes later the same read was clean, with 19 rows, 0 warnings and `cache-control: public, max-age=600`. So whole weeks are being rejected (`perWeek` rejected → one warning per day, `worker/index.ts:1501`) and not single days, and the rows still arrive from company-dated overrides.

The client turns each of those warnings into a failed day (`failedDaysOf`, `Calendar.tsx:503`), shows the warning banner (`Calendar.tsx:600`) and retries. For that minute or two, a visitor sees today's cell marked as not loaded even though Oracle, which reports tonight, is right there in it. The operator's focus (1) is that no failure is ever shown as a fact. This failure isn't even true: the day did load.

## What
- Find out why a cold read rejects whole weeks. Candidates: the 50-subrequest budget being spent by the shared reads that run before the week reads (`nasdaqWindow`, memos, leads, `sheetEstimates`, `readMovedDays`), the 0133 confirm cap, or a Finnhub 429 on the range call. Log which one fires in `health` and don't guess.
- Fix the cause. If a week can't be read, but each of its days already has a last good copy or company-dated rows, serve those days with "checking" (`uncheckedDays`) and no "Couldn't load" warning.

## Acceptance criteria
- [x] A worker vitest that simulates a cold colo (no per-day caches, the share present, subrequests capped at 50) reading `2026-12-14..2026-12-24` returns 0 "Couldn't load" warnings for days that have a last good copy or a company-dated row.
- [x] A day that truly failed (no copy, no override, feed error) still says "Couldn't load", as 0026 requires.
- [ ] On production, the next critique's first `/api/calendar` read of the coming two weeks returns 0 "Couldn't load" warnings, or the PR says why it can't be checked.
- [ ] Phone 390×844 and desktop 1440×900: a day served from its copy shows its rows with no failed-day state.

## Test plan
`tests/unit/` worker test with a MemCache and a fetch stub that counts subrequests: a cold read of two weeks returns no "Couldn't load" for covered days, and does return it for an uncovered day whose feed call fails.

## Out of scope
Pre-warming caches from a cron trigger (that needs `wrangler.jsonc`, which is frozen; it would go in a `proposal/`).
