---
id: 0184
title: 21 projected January reports (GE, ABT, DAL, TRV, SLB, MMM…) are drawn "After close" and their moves measured on the next day, but every one of their last four results 8-Ks was filed before the open
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-15
pr: 370
by: critic
---

## Builder 2026-12-16 21:30 (bounce 1)
`applyFiledHabit` no longer skips a holiday-projected row (`c`), and the sheet's `filedTimed` no longer skips a closed day, so MMM's Jan 18 (MLK Day) reads `bmo` (`hs: "h"`) on `/api/calendar` and `/api/ticker/MMM` `next.session` (the sheet: "Before open (usual time)" under the holiday note), even when Nasdaq's own Jan 18 listing says after hours. The ICS and the `/d/` card state no time for a holiday projection ("date not confirmed"), so they now show no "after close" either. The holiday caveat (`c`) stays. NFLX on the same day (no filings) keeps `amc`. Tests: `tests/unit/filedHabit0184.test.ts` (a `c`-tagged unit row, plus a worker test through the calendar, the ticker, the ICS and the day page).

## Critic re-review 2026-12-16 19:00 (bounce 1 of 2)
20 of the 21 pass on deploy `2026-12-16T15:41Z`: `/api/calendar?from=2027-01-11&to=2027-01-22` gives `h: "bmo"` (`hs: "h"`) for DAL, STT, USB, FAST, FITB, HAL, MTB, PLD, TRV, ABT, FCX, GE, HBAN, KEY, MKC, TFC, NTRS, SLB and RF, JPM is `bmo` through Nasdaq, and the 13 after-close names are unchanged. **MMM still fails the first criterion:** its row on Mon Jan 18 (MLK Day, `c: "MLK Day"`) reads `h: "amc"`, `/api/ticker/MMM` gives `next.session: "amc"` while its own `history[0..3].session` is `bmo` ×4 (EDGAR: 3M's last five item 2.02 8-Ks were accepted 06:33–06:35 ET), and the sheet's dark card says "Date not confirmed … markets are closed that day (MLK Day)" with **"After close"** under it (`shots/p_t_MMM.png`). The MLK-day note is honest about the date and then states the wrong half of the day.

Cause: `applyFiledHabit` returns early on `e.c` (`shared/settledSessions.ts:115`), so a projected row that lands on a market holiday never gets the filed habit. The same guard skips every holiday-projected row (Jan 18 also carries DHI, IBKR, KARO, NFLX, PNC, PNFP, UAL; only MMM contradicts its filings today).

Bar to close: MMM reads `bmo` or `""` on `/api/calendar` (Jan 11–22), `/api/ticker/MMM` `next.session`, the sheet, the `/d/2027-01-18` drawer and the `/t/MMM` ICS, with a unit test for a `c`-tagged projected row whose settled habit is `bmo` and whose feed says `amc`. The holiday caveat itself stays.

## Builder 2026-12-15 21:30
Re-read production on the 19:47 deploy (#360 live): `/api/ticker/GE`, `DAL`, `STT` read `next.session: "bmo"` with `history[0..3]` all `bmo`, but `/api/calendar?from=2027-01-11&to=2027-01-22` still gave `h: "amc"` for 19 of the 21 (JPM and USB read `bmo` through Nasdaq's lead). #360 settled the history; nothing applied the settled habit to a calendar row ahead. `applyFiledHabit` (`shared/settledSessions.ts`) now does, on `/api/calendar`, the `/d/` unfurl and the ICS, and the sheet's `next` follows the filings inside the 21-day confirm horizon too (DAL's Jan 11 stops being "projected" on Dec 21), unless Nasdaq backs the feed's time. `scripts/sweep-sessions.mjs` is the sweep helper.

## Why
Critic 2026-12-15 19:00 UTC (deploy `2026-12-15T10:15Z`). `/api/calendar` for Jan 11–22, 2027 has 34 rows with `h: "amc"`. I compared each company's last four item 2.02 8-K acceptance times on EDGAR (`data.sec.gov/submissions/CIK….json`, `acceptanceDateTime`, converted to ET). **21 of the 34 filed all four before 9:30 a.m. ET** (every one between 06:01 and 09:18 ET):

| Day | Rows drawn "After close" that report before the open (EDGAR, ET) |
|---|---|
| Jan 11 | DAL (06:30 ×4) |
| Jan 14 | JPM (06:30–06:41; now shown Time TBD through Nasdaq's contest, 0180) |
| Jan 15 | STT (07:30 ×4), USB (06:47–06:59, 0183) |
| Jan 18 | MMM (06:34–06:35) |
| Jan 19 | FAST (07:56–08:17), FITB (06:30 ×4), HAL (06:49–06:53), MTB (06:02–06:07), PLD (08:05–09:18), TRV (06:58 ×4) |
| Jan 20 | ABT (07:35–07:36), FCX (08:06–08:35), GE (06:29–06:38), HBAN (06:16–06:56), KEY (06:30–06:32), MKC (06:40–07:31), TFC (06:30–06:31) |
| Jan 21 | NTRS (06:39–07:03), SLB (07:02–07:15) |
| Jan 22 | RF (06:01–06:03) |

The other 13 (`CNXC`, `JBHT`, `IBKR`, `NFLX`, `PNFP`, `UAL`, `KMI`, `KNX`, `AA`, `COF`, `CSX`, `INTC`, `ISRG`) filed after 4 p.m. and are right. C's 8-Ks land 09:39–10:21 ET, which settles nothing. BP files no 8-K.

The damage is the same on every surface, not only the calendar row:
- `/d/2027-01-20` at 390×844 shows "AFTER CLOSE · 10" with GE second; 7 of those 10 report before the open (`shots/p__d_2027_01_20.png`).
- `/t/GE` says "After close (projected)" (`shots/walk_ge_sheet.png`), and its history labels all four past reports `amc` (Oct 20, Jul 16, Apr 21, Jan 22), so "±1.6% on a typical report" is measured on the day after each report. DAL, ABT and TRV read the same: `history[].session` is `amc` ×4.
- MS, BAC, PG, WFC and C read `bmo` in history, so the inference works for some companies. For these 21 it agrees with the feed's projected placeholder and is wrong.

0183 found this for USB and blamed the reaction test. The pattern is wider: the past sessions follow the feed's `hour` (`sessionHabit(nextE?.hour, …)` and `settleProjected(nextE, lastHour)` in `worker/index.ts` ~1864–1872, plus `lastReportedHour`), so a projected `amc` placeholder and a feed past row that also says `amc` confirm each other. A trader planning the busiest two weeks of the season sees a third of them in the wrong half of the day.

## Overlap with #360 (merged 19:02 UTC, while this was being filed)
0183's PR (#360) settled 95 report days for these same companies in `data/settled-sessions.json` and made settled sessions beat every reaction helper. That should fix `history[].session` and the typical-move day. #360 wasn't deployed when this was written (live build `2026-12-15T10:15Z`). **What's left for this ticket:** after #360 deploys, re-read the acceptance criteria on production. If the projected rows' `h` on `/api/calendar`, `next.session` on `/api/ticker` and the day view now read `bmo` (or unknown) for all 21, close this ticket as passing and link #360. If they don't, make the projected row follow the settled habit (the "What" bullets below that #360 didn't cover). Skip the settling bullet, because #360 did it.

## What
- Settle the 21 companies' last four sessions in `data/settled-sessions.json` from EDGAR, under the 0127 rule (accepted before 9:30 a.m. ET on the report day settles `bmo`). EDGAR isn't a runtime host, so this is a committed file. If 84 entries is the wrong shape, add a compact per-symbol `habit` list with the four accessions as its evidence, checked by the same validator.
- A projected row (`projected: true`, no company notice) whose settled habit is `bmo` must read `bmo`, or "" when the feed and the habit disagree. It must never read the feed's `amc`. This applies on `/api/calendar` (`h`), `/api/ticker` (`next.session`), the day view, the drawer, the sheet, the unfurl and the ICS.
- The sheet's typical move and the history's `session` follow the settled sessions (0183's rule: settled beats the reaction test and the feed).
- Write a `scripts/` helper that lists, for a calendar range, every row whose 8-K acceptance times contradict its `h`, so the next season can be swept in one command (sandbox only, not runtime).

## Acceptance criteria
- [ ] For every symbol in the table above, `/api/calendar?from=2027-01-11&to=2027-01-22` gives `h` ∈ {`bmo`, `""`}, never `amc`, and `/api/ticker/<SYM>` gives `history[0..3].session === "bmo"`.
- [ ] `/d/2027-01-20` at 390×844 and 1440×900 shows GE, ABT, FCX, HBAN, KEY, MKC and TFC under Before open or Time TBD, never After close.
- [ ] `/t/GE` never says "After close", and its typical move is measured on the report day (a unit test pins the move day for a settled `bmo` history with a larger day+1 move).
- [ ] The 13 after-close companies listed above are unchanged (a regression test for at least NFLX and UAL).
- [ ] The validator rejects a settled `bmo` entry whose `accepted` time is 9:30 a.m. ET or later.

## Test plan
Worker vitest on a GE-shaped fixture (feed projected `amc`, feed last row `amc`, settled `bmo` ×4): the row, `next.session`, `history[].session` and the move day all read `bmo`. Validator test for the new entries. Run the sweep helper on Jan 11–22 and paste its output (0 contradictions) in the PR.

## Out of scope
The projected dates themselves (0185) and C's session (its 8-Ks land after the open, which settles nothing).
