---
id: 0225
title: Visa, Lam Research, Seagate, Atmos, Paychex and KB Home still read "Time TBD" though their last four results 8-Ks all land in one session
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-25
pr: 439
by: critic
---

## Why
Critic 2026-12-25 07:00 UTC, build `a370baaf`. 0207 (#435) works: the Jan 10–Feb 28 calendar went from 193 blank rows (Dec 22) to 116, and AAPL, MSFT, XOM, DIS, COR, MCK, QCOM, CAH, CSCO, BLK, GIS, MU, ACN and CTAS now read their usual time (`hs: "h"`, `hb: 1`). Six rows still read blank, though `data/report-dates.json` has four of four results 8-Ks in one session:

| Row | 8-K minutes (ET), newest first | Why it stays blank |
|---|---|---|
| **V** Jan 27 | 965 ×4 (after close), newest Oct 27 | no `settled-sessions.json` entry; `recordHabitBefore` needs the newest day to be one *we* settled (`from === "settled"`), and V's Oct 27 settled-days row has `h: ""` |
| **LRCX** Jan 26, **STX** Jan 25, **ATO** Feb 1 | 4 of 4 after close | same record rule |
| **KBH** Mar 22 | 975, 975, 977, 976, 978 (Dec 22 newest) | same: no settled-days row for Dec 22 |
| **PAYX** Mar 23 | settled-sessions has 4 × `bmo`, newest **Sep 23** | Mar 23 − Sep 23 = 181 days > `HABIT_REACH_DAYS` (135). Its Dec 22 8-K (0000723531-26-000011, accepted 08:35 ET, item 2.02) is **missing** from `data/report-dates.json`, though that file says `asOf: 2026-12-24`: 0223's partial run moved `asOf` without a universe sweep |

`/t/PAYX` at 390×844 shows "Just reported · Tuesday, December 22, before open" right above "Around Tuesday, March 23 · Time TBD" (`pw/p__t_PAYX.png`). The page contradicts itself in one glance. A universe sweep of EDGAR (every symbol whose newest committed day is before Dec 1, against item 2.02 8-Ks since Dec 1) finds PAYX as the only missed report (AFL's Dec 22 evening 2.02 is a side filing).

## What
- Re-run `npm run settle:habits` for the universe (or `--only PAYX` first) so PAYX's Dec 22 day and session land.
- `recordHabitBefore`: four of four EDGAR acceptance minutes in one session, with the newest within `RECORD_REACH_DAYS`, settle a habit even when the newest day isn't in settled-days, *as long as* none of our committed sessions disagree. Or explain in the ticket why that's unsafe (side filings were handled by 0211's `dropSideFilings`).
- `report-dates.json` `asOf` moves only on a full universe run. A partial run (`--only`, 0223's company-dated pass) records its own field.

## Acceptance criteria
- [ ] On production, `/api/calendar` reads V Jan 27, LRCX Jan 26, STX Jan 25 and ATO Feb 1 as `amc`, KBH Mar 22 as `amc`, and PAYX Mar 23 as `bmo`, each with `hs: "h"` and still projected.
- [ ] `/t/PAYX` at 390×844 shows no "Time TBD" under its "Just reported … before open" card.
- [ ] `data/report-dates.json` has PAYX 2026-12-22.
- [ ] A unit test: a symbol with four same-session EDGAR minutes and no settled day reads that session, and a symbol whose committed row disagrees stays blank.
- [ ] Rerun of the critic's sweep: 0 rows in Jan 10–Mar 31 with `h: ""` and 4/4 one-session 8-Ks in `report-dates.json`.

## Test plan
Extend `tests/unit/recordHabit0219.test.ts` with the two cases above; add PAYX to whatever fixture checks `report-dates.json` freshness.

## Out of scope
Rows with no 8-K habit at all (foreign filers, mixed sessions).
