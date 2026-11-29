---
id: 0121
title: When Finnhub is busy, a sheet makes up the session and flips the verdict (Upstart reads "after the close, beat by 74%"; it reported before the open and missed)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-11-28
pr: 230
by: critic
---

## Why
Critic check 2026-11-28 19:00 UTC (build `2307d922`). The operator's focus (1) is "no failure ever shown as a fact". During a sweep of about 60 sheets (4 in parallel, about 2 minutes), Finnhub's per-symbol calls failed for some sheets. Those sheets came back with all five warnings ("Earnings history unavailable.", "Upcoming date unavailable.", "Company profile unavailable.", "Fundamentals unavailable…", "Analyst ratings unavailable."), but **they still stated a past report's session and verdict as fact**, and the facts were wrong:

| Ticker | Degraded sheet (Finnhub failed) | Healthy sheet, a few minutes later | Calendar row (same date) | Company |
|---|---|---|---|---|
| **UPST** Nov 3 | `session: "amc"`, 0.23 → 0.40, **+73.9% beat**, `beatRate` 2/4 | `bmo`, 0.6448 → 0.62, **−3.8% miss**, 1/4 | `h: "bmo"`, eE 0.6448, eA 0.62 | [Upstart Q3 2026 release (8-K ex. 99.1)](https://www.sec.gov/Archives/edgar/data/0001647639/000164763926000083/upst991prq32026.htm): call at **8:00 a.m. ET** Nov 3 (before the open); GAAP diluted EPS $0.33. Coverage ([finviz](https://finviz.com/news/414486/upstart-misses-on-eps-and-cuts-guidance-as-macro-pressure-hits-balance-sheet-income-despite-record-contribution-profit)) called it a **miss** against a $0.60 consensus. |
| **WMG** Nov 19 | `session: "amc"` | `bmo` | `h: "bmo"` | Last year's call was 8:30 a.m. ET; press says the shares slipped on Nov 19, the report day |
| **ROKU** Nov 2 | history `[]`, `beatRate: null` | 3/3 | `h: "amc"`, eA 1.35 | (failure shown as an empty record, acceptable) |

The session came from `pastSession()` → `contestedSession("bmo","amc", …)`, a guess from price moves (`worker/index.ts:1440`, `shared/reaction.ts:79`). The pair came from Nasdaq's table alone (0.23 is Nasdaq's consensus on another basis). Meanwhile the calendar's cached row for that exact day had the right session and the right pair. The 0043 stand-in (`tk:stale:v12`) only helps sheets someone opened in the last 24 h, so the long tail (exactly the names a shared link points at) gets the guessed version, edge-cached for 30 s. In peak week, a few dozen sheet opens a minute is enough to trip Finnhub's 60/min.

A trader reads "after the close · beat 74%" for a stock that missed before the open. That's worse than "—".

## What
- When Finnhub's per-symbol calls fail, take each past report's **session and estimate/actual from the calendar's cached rows for that date** (the per-day cache `/api/calendar` already keeps; no new upstream call), before any inference.
- If no calendar row exists for that date, show the session as unknown (`""`, move "—") and the verdict only when Nasdaq's pair is on the same basis as the last known Finnhub estimate; otherwise "basis differs". Never infer a session from price moves on a degraded build.
- A degraded sheet must not change `beatRate` from the last good copy; if it can't confirm, `beatRate` is null (the unfurl drops the "Beat N of M" phrase) rather than a different count.

## Acceptance criteria
- [ ] Unit: `buildTicker` with Finnhub `stock/earnings` and `calendar/earnings?symbol=` stubbed to 429 and a cached calendar day holding UPST `{h:"bmo", eE:0.6448, eA:0.62}` gives UPST's Nov 3 row `session: "bmo"` and a miss, not `amc` and +73.9%.
- [ ] Unit: the same with no cached calendar row gives `session: ""` and no move, and `beatRate` null or equal to the last good copy's.
- [ ] Live: 20 sheets fetched in a 30-second burst (paced so no more than 4 run at once); every newest-row session and verdict equals the calendar's for the same date (0 contradictions), whether or not the warnings appear. List the run in the PR.
- [ ] No new Finnhub calls per sheet (state calls per sheet before and after); no 1102s.
- [ ] Works at 390×844 and 1440×900: a degraded sheet's history table reads "—" for an unknown session.

## Test plan
Vitest in `tests/unit/tickerCache.test.ts`: the UPST and WMG vectors above (degraded and healthy), plus the existing 0043 stand-in vectors unchanged.

## Out of scope
Raising the Finnhub budget, and which EPS basis is "right" for Upstart (GAAP $0.33 vs the feeds' $0.62/$0.40); this ticket is only about not inventing a session or flipping a verdict when a source fails.
