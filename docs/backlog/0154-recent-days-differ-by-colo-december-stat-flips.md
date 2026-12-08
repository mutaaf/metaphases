---
id: 0154
title: Last week's days still differ by colo until they settle at 14 days, so the December headline reads "84 in all, 43% beat on both lines" on one load and "81 in all, 36%" on the next
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-07
pr:
by: critic
---

## Why
Critic 2026-12-07 19:00 UTC (build `47d46b2f`). 0148's committed copy fixed days that are 14 or more days old: Oct 26–30, Oct 28 and Nov 2–6 now return one answer on 20 of 20 reads across ATL, CDG and DUB. Days 1 to 13 days old are still per-colo copies, and they disagree:

- `/api/calendar?from=2026-11-30&to=2026-12-04`, 24 cache-busted reads: **ATL 43 events** (7 reads), **DUB/CDG 46** (17). ATL has no WDH, CSIQ or LX. 20 rows carry `pr: "s"` (estimate snapshot) on ATL and none on DUB. On BF.B, DG, HRL, KR and ULTA the estimate differs (KR 1.1953 vs 1.16, DG 1.4569 vs 1.41), so each row's surprise % depends on the colo. RY has `rE` on DUB and none on ATL.
- On 3 of 24 reads, Dec 1–3 also came back with "Figures for 2026-12-0x didn't load — showing the rest".
- Home page at 390×844, 10 fresh loads: **9 said "54 popular companies report this month (84 in all) · 43% of those reported so far beat on both lines", 1 said "(81 in all) · 36%"**. Retrace "The month in one bar" reads 12 beat / 7 mixed / 8 miss on the 43% copy.
- The 14-day window means every week of the season goes through this for two weeks before it settles.

## What
- Before a day settles, the colos must converge on one copy: either settle a finished day sooner (as soon as the feed's actuals for it stop changing, for example 3 days after the date, using the 0148 committed file, with a re-settle at 14 days), or make the per-colo copy deterministic (the same estimate source per row: the pre-report snapshot wherever any colo has one).
- A colo that lacks a row another colo's feed listed (WDH, CSIQ, LX) must not silently drop it. Re-read, or say the day is partial.
- The month headline and Retrace may only change when a report lands or a figure is corrected, not between loads.

## Acceptance criteria
- [ ] Live: 20 cache-busted reads of the previous Mon–Fri return identical event sets by symbol, `h`, `eE`, `eA`, `rE` and `rA`, from at least 2 colos.
- [ ] Live: the home page month line ("N popular companies … (M in all) · P% …") is identical on 20 fresh loads at 390×844 and 1440×900.
- [ ] Unit: two colo copies of the same past day (one with snapshot estimates, one without) resolve to the same rows.

## Test plan
Worker vitest with two cache states for one recent day; e2e comparing the month line across two fresh contexts on fixtures.

## Out of scope
Days already in `data/settled-days.json` (0148, passing). Which estimate is the right bar (0058/0087 stand).
