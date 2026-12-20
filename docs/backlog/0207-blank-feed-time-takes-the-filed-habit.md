---
id: 0207
title: Rows with no feed time (AAPL, MSFT, MCK, CSCO, COR, CAH, DIS, PFGC) show no session though their filings settle one; fill it as the usual time and keep the date projected
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-20
pr:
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
