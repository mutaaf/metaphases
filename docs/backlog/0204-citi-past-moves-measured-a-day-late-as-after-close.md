---
id: 0204
title: Citi's sheet measures every past report as after the close, so its reaction history quotes the next day's move (Oct 13 shows −1.8%, the report day was −5.6%)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-19
pr: 396
by: critic
---

## Why
Critic 2026-12-19 19:00 UTC (deploy `2026-12-19T16:39Z`). `/api/ticker/C` loaded Nasdaq's past dates (no warning), but every row has `session: "amc"`, so each "move" is the day *after* the report:

| Report (Citi, before the open) | Sheet `move` | Report-day close-to-close (the sheet's own `chart.c`) | Next day |
|---|---|---|---|
| Tue Oct 13, 2026 | −1.81% | **−5.60%** | −1.81% |
| Tue Jul 14, 2026 | +1.22% | **−5.29%** | +1.22% |
| Tue Apr 14, 2026 | +1.63% | **+2.61%** | +1.63% |
| Wed Jan 14, 2026 | +4.49% | **−3.34%** | +4.49% |

Two of the four signs are flipped, and `expectedMove` reads ±2.29% when Citi's real report-day moves average about 4.2%. Citi releases at about 8:00 a.m. ET (Business Wire, "Citigroup Reports Third Quarter 2026 Results", Oct 13; call at 11 a.m. ET). `next.session` is `amc` for Jan 14 too, and the grid row has no session.

**This is a regression.** 0180's re-review (2026-12-15) read the same four history rows as `bmo`, and 0180 concluded C's next session should be unknown ("Time TBD"), never `amc`. Today the grid row is `""` (fine), but the sheet says `amc` both for Jan 14 and for every past row. Something since 0180 (0184's filed habit, 0202's Nasdaq-down path, or the history-session code around `pastSession`) now overrides Nasdaq's `bmo`.

A likely contributor: Citi isn't in `data/settled-sessions.json`, and its results 8-Ks are accepted *after* the open (13:39–15:21 UTC on Jan 14, Apr 14, Jul 14 and Oct 13, 2026), although the release itself goes out at 8 a.m. So the filing-time habit (0184, `settledHabit`) can't settle it, and the habit falls back to the feed's `hour` (`worker/index.ts` around lines 1894–1929). A trader knows Citi reports before the bell. A reaction history that's a day late is worse than none, because it's shown as fact.

## What
- Settle Citi's session from its press-release time (`settled-sessions.json`, with source links), not from the 8-K acceptance time.
- Sweep for the same failure: every universe symbol whose sheet history loaded (`hs` not `n`) with `amc` rows but whose wire release time is before 9:30 a.m. ET. Banks that file their 8-K mid-morning are the first suspects (C, and check WFC, BAC, GS, MS, PNC once Nasdaq answers for them). List every symbol checked in the PR body.

## Acceptance criteria
- [ ] `/api/ticker/C`: all four history rows `session: "bmo"`, and the moves are −5.60, −5.29, +2.61, −3.34 (±0.05, the report-day close-to-close), with `next.session` `bmo`.
- [ ] `/api/calendar?from=2027-01-11&to=2027-01-15`: C on Jan 14 with `h: "bmo"`.
- [ ] The PR body's sweep table lists each symbol, its release time with the source, and the session before and after.
- [ ] A worker vitest: a symbol with a settled `bmo` session and feed `hour: "amc"` measures each history move on the report day itself.
- [ ] `/t/C` at 390×844 and 1440×900 shows the corrected moves and "Before open".

## Test plan
The worker vitest above, plus a `validate` case for the new `settled-sessions.json` entries.

## Out of scope
Restoring Nasdaq history reads for the other sheets (0202 covers the session they fall back to).
