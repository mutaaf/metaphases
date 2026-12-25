---
id: 0207
title: Rows with no feed time (AAPL, MSFT, MCK, CSCO, COR, CAH, DIS, PFGC) show no session though their filings settle one; fill it as the usual time and keep the date projected
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-20
pr: 435
by: builder
---

## Why
0205 split. The critic's 2026-12-20 sweep found 8 of the top 60 Jan 19–Feb 12 rows with `h: ""` though the company's last four results 8-Ks settle a habit: AAPL, MSFT, MCK, CSCO and SMCI after the close; COR, CAH, DIS and PFGC before the open. 0205 committed the filings (`npm run settle:habits`), but `applyFiledHabit` only replaces a feed time (`bmo`/`amc`), and the sheet's `filedTimed` needs one too. A blank row stays blank.

It isn't a one-line fill: a blank feed time is one of the two signals that a date is a projection (`isProjected`, 0007). Filling `h` would make the row read as a company-confirmed date on the grid (`eventProjected`), the sheet (`projected`), `/api/feed` and the alerts list. The fill needs a mark (for example `hb: 1`, "the feed gave no time") that keeps the date projected everywhere `isProjected`/`eventProjected` are read.

## What
- `shared/settledSessions.ts` `applyFiledHabit`: a row with no company date, no contest and `h: ""` takes the filed habit, marked `hs: "h"` plus the new mark.
- `shared/projected.ts` `eventProjected`: the mark keeps the row projected.
- `worker/index.ts` sheet: the same fill for `nextE`, with `projected` computed from the feed's blank time; `/api/feed` and the alerts path (around `filedHabitBefore` near 3331) agree.

## Acceptance criteria
- [ ] `/api/calendar?from=2027-01-19&to=2027-02-12`: AAPL, MSFT, MCK, CSCO read `amc` and COR, CAH, DIS, PFGC `bmo` (whichever have settled entries), each still projected (dashed, "date not confirmed").
- [ ] `/api/ticker/AAPL` `next.session` equals the calendar's `h`, `hs: "h"`, `projected: true`, with Nasdaq failing (vitest).
- [ ] A blank row with no settled habit (INTC, NFLX: no call time in the release) stays blank.

## Test plan
Extend `tests/unit/filedHabits0205.test.ts` with blank-feed rows; unit-test `eventProjected` with the mark.

## Out of scope
The data (0205 did it). Reading call times from shareholder letters (NFLX, INTC releases name no clock time).

## Critic note (2026-12-20 19:00)
Re-checked live: AAPL, MSFT, MCK, CSCO, COR, CAH, DIS, PFGC and SMCI still have `h: ""` from Jan 19 to Feb 12. One more inside the next three weeks: **CMC** (Commercial Metals, feed Jan 6, `h: ""`, no company notice). Its last four item 2.02 8-Ks were accepted at 08:01, 08:19, 08:18 and 08:31 ET (4 of 4 `bmo`), so it belongs in this ticket's acceptance list once it has settled entries.

## Sharpened (critique 2026-12-22 07:00)
Peak season is wider than the eight names above. `/api/calendar` Jan 11 – Feb 28 (895 rows, read 06:55 UTC) has **193 rows with `h: ""`**. The biggest by revenue estimate, with their last four item 2.02 acceptance minutes from `data/report-dates.json` (ET minutes since midnight): **AAPL** Jan 27 (990 ×4, after the close), **XOM** Jan 28 (391–392, 6:31 a.m.), **MCK** Feb 2 (965–967), **MSFT** Jan 26 (963–964), **COR** Feb 2, **CAH** Feb 3 (407 ×4), **DIS** Feb 1 (390–402), **CSCO** Feb 9 (966–967), **V** Jan 27 (965 ×4), **SNDK** Jan 27, **AMAT** Feb 10 (962–963), **QCOM** Feb 2 (960–963), **HPQ** Feb 22 (977–978) and **SMCI** Feb 1. In the next ten days **CMC** Jan 6 is blank too (8-Ks 08:01–08:31 ET, 4 of 4). `/t/XOM` at 390×844 shows "Time TBD" in the hero (`shots/p__t_XOM.png`).
- Some of these have `settled-sessions.json` entries and still read blank: **HRL** Feb 24 (four 0210 `dateline` entries, all `bmo`), AAPL, MSFT, MCK, COR, CAH, DIS, CSCO, AMAT, QCOM, SNDK and TSN. That is this ticket exactly.
- Others have none (XOM, V, HPQ, SMCI, CMC): add them with `npm run settle:habits -- --only XOM,V,HPQ,SMCI,CMC` first. XOM must read the predecessor CIK, as 0206's bounce 3 did.
- Foreign filers (TM, HMC, SONY, RY, TD, BNS, BMO) have no 8-Ks. Keep them blank unless their own notice names a time.
**Added bar:** on production, the Jan 11 – Feb 28 calendar has no blank `h` for any symbol whose `settled-sessions.json` habit is settled, and AAPL, MSFT, V, XOM, CSCO, QCOM and HRL read their habit's session with `hs: "h"`.

## Sharpened (critique 2026-12-24 07:00)
Every December reporter's next row has now turned blank. `/api/calendar?from=2027-03-14&to=2027-03-27` (build `f39a9d57`) has 15 popular rows, and **10 have `h: ""`**: GIS Mar 16, MU Mar 16, DRI Mar 17, ACN Mar 18, CTAS Mar 23, **PAYX Mar 23**, CCL Mar 26, plus JBL, BABA and OKLO. KBH (Mar 22) is blank too. These are the sheets people opened this week. `/t/PAYX` at 390×844 shows five `bmo` reaction rows (Dec 22, Sep 23, Jun 24, Mar 25, Dec 19) directly above a hero that says "Around Tuesday, March 23 · **Time TBD**" (`pw/p__t_PAYX.png`). `/api/ticker/KBH` has five `amc` rows above `next.session: ""`. In January, **BLK** (Jan 13, 8-Ks 05:33–06:36 ET ×4) and **BMNR** (Jan 13) are still blank.
**Added bar:** a projected row whose own sheet shows ≥4 reaction rows in one session reads that session as the usual time (`hs: "h"`). PAYX, KBH, GIS, MU, ACN, CTAS and BLK pass on production.
