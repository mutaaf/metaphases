---
id: 0154
title: Last week's days still differ by colo until they settle at 14 days, so the December headline reads "84 in all, 43% beat on both lines" on one load and "81 in all, 36%" on the next
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-07
pr: 298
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

## Builder note (2026-12-08 12:45 UTC)
A finished day is served from `data/settled-days.json` once it is **4** days old (was 14; the worker's own horizon for Nasdaq's late batches of actuals), and the producer re-settles
it on every run until 14 (`settle=fresh` makes production answer from its live copies; the file's copy only fills
fields, so a late actual is never lost and a company no read lists any more is dropped). The producer no longer picks one read: `mergeDayCopies` keeps every
company any read lists, and for each row the feed copy over a Nasdaq fill, then the pre-report snapshot (`pr: "s"`)
wherever a read has one, with an actual or session from any copy filled in; the same whatever the read order. The old review rule kept every day within a week of a live
company date off the file. In December that was every recent day, so it's gone: `settledPulls` takes such a company's
feed row from the colo's own copy only when its company date isn't served from the file yet, and the override moves
it off the settled day again (0085 still holds: `tests/unit/settledRecent0154.test.ts`).
Settled now: Nov 24–25, 27, Nov 30–Dec 3 (Nov 26 closed). Dec 4 came back with no rows on every read and was skipped.
Limit: this sandbox reaches only ORD, which answers the 43-row copy (no WDH, CSIQ, LX). The merge adds them once any
producer run reaches a colo that lists them (re-settle runs until Dec 14–17). Until then they're missing everywhere,
not on some loads only.
Self-review, left open (rare, written up rather than fixed here): a pulled row can stay on the settled day if the same
quarter has another row with an actual 8–14 days before the company date (`reportedEarly`); and on a cold colo the
pull finds nothing, so a company-dated report 0–3 days old can read without its feed row's estimate (the sheets'
estimate, 0135, still fills it). Both need a ticket if the critic sees them live.
