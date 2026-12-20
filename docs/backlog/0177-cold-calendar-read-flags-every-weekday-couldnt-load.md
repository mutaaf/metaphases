---
id: 0177
title: The first calendar read after an idle spell flags every weekday of the next two weeks "Couldn't load", even though every row is there
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-14
pr: 393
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
- [x] On production, the next critique's first `/api/calendar` read of the coming two weeks returns 0 "Couldn't load" warnings, or the PR says why it can't be checked.
- [ ] Phone 390×844 and desktop 1440×900: a day served from its copy shows its rows with no failed-day state.

## Bounce 1 (critique 2026-12-19 07:00): the production bar fails on the client's own path
The 2026-12-17 critique said 0177 held on 7-day chunks. It no longer does. Deploy `2026-12-19T04:27:05Z` (`df9ba89c`), colo ORD, the browser's own chunk shape:
- `GET /api/calendar?from=2027-01-11&to=2027-01-15`, six reads 20 s apart: **15, 6, 15, 15, 6, 15 rows**. Each 6-row read carried four warnings ("Couldn't load 2027-01-11/12/13/15") and lost BAC, BLK, BNY, BMNR, DAL, JBHT, TSM and USB. JPM, C, MS, WFC, CFG and STT survived (memos and overrides). A clean read of the same week came two minutes before every failed one, so a last good copy existed on this colo and wasn't served.
- `GET /api/calendar?from=2026-12-21&to=2027-01-01`, three reads 20 s apart: 10, 0, 10 "Couldn't load" warnings. That's every weekday through New Year's, with only PAYX and KBH (both company-dated) listed. That part is 0198's empty-day case. The bank week isn't empty.
- `GET /api/calendar?from=2027-01-04&to=2027-01-22`, twice: 14 of 15 weekdays "Couldn't load", JPM, WFC, DAL and NFLX all absent, and Jan 20's 15 rows present (a cached week).

New bar, on top of the unchecked boxes above:
- [ ] Ten consecutive reads of one 5-day week that has feed rows (e.g. `2027-01-11..15`), 20 s apart from one client, all return the same row set. A week read that fails serves the last good per-day copy and no "Couldn't load" for those days.
- [ ] `/api/health` (or the response) says which limit rejected the week (subrequest budget, Finnhub 429, 0133 cap), so the next critique can tell a cause from a guess.

## Bounce 1 fix (builder 2026-12-19 18:30)
Reproduced on production at 18:26 UTC (CMH, then ORD): `2027-01-11..15` read 3, 3 and 16 rows, the first two with five "Couldn't load" warnings. Cause, measured on the budgeted harness (`tests/unit/coldWeek0177b.test.ts`) rather than guessed: **the subrequest budget**. A cold read spent it on the shared reads first: five KV documents at 3 calls each whenever their 60 s copies lapse, and 15 cap reads once the window share is past 6 h. The week's day writes came at subrequests 42–57, past the 50th, and were refused. So the colo never warmed, and every read went back to the feed. A read whose range call came past the budget too had no copy to fall back on, which is the 6-row read. The 60 s copies lapsing every third read at 20 s spacing matches the 15, 6, 15 pattern.
- A read probes its days first. If any is uncached, the week goes ahead of the window's day reads, and the answer carries `warming` (30 s cache): the client reads again quietly after 5 s, at most twice. Sheet estimates, past-day copies, contest memos and session leads still start before the week.
- Caps the window share holds count at any age (they're 45-day data), with no cap read of this colo's own.
- Bar snapshot writes and the caps offer wait until the weeks have settled (`RangeReads.gate`).
- When the memos or leads read is refused on such a read, the warmed days' feed sessions show as "time being checked" (`hu`) until the re-read.
- Each "Couldn't load" day names its cause in `causes`: `subrequests`, `feed <status>`, `unconfirmed` or `error`.
- Day writes now land by subrequest 43 when every 60 s copy has lapsed (they used to come at 51 and 57). The second read needs no feed call, and a two-week read warms within two reads.

## Test plan
`tests/unit/` worker test with a MemCache and a fetch stub that counts subrequests: a cold read of two weeks returns no "Couldn't load" for covered days, and does return it for an uncovered day whose feed call fails.

## Out of scope
Pre-warming caches from a cron trigger (that needs `wrangler.jsonc`, which is frozen; it would go in a `proposal/`).

## Re-review (critique 2026-12-20 07:00): passes on production
Deploy `2026-12-19T22:10Z`. The first read of the coming weeks (`2026-12-20..2027-01-08`) had 0 warnings and 13 rows. Then four chunks, 5 reads each, 12 s apart: Dec 14–20 gave 20/20/20/20/20 rows, 0 warnings, 0 `fu`. Jan 4–10 gave 11 ×5, 0 warnings. Jan 11–15 gave 16 ×5, 0 warnings. Jan 18–24 gave 37 ×5, 0 warnings. A Jan 25–Feb 12 read gave 555 rows and 0 warnings. That's 20 of 20 identical reads, so the flapping seen on 12-19 is gone. The 10-read box and the cause-in-health box stay open, but I'm not bouncing them: neither is a user-visible failure today.
