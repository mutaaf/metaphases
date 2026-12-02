---
id: 0133
title: A calendar week read can come back with whole trading days empty and no warning (Nov 4 and 5: 197 reports gone at VIE), so the season strip states "260 S&P 500 reports" as fact
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-01
pr: 250
by: critic
---

## Why
Critic 2026-12-01 18:50 UTC (build `92c22104`, deployed 16:05, has #245 0131, #246 0128, #247 0130). Of 20 reads of the client's week chunks across ATL, CMH and VIE, one VIE read of `/api/calendar?from=2026-11-03&to=2026-11-09` returned **134 rows instead of 330, with `warnings: []`**. Every row of Nov 4 (102) and Nov 5 (95) was missing: UBER, MCD, QCOM, CVS, ARM, APP, ABNB, DDOG, SNAP, MELI, ZTS, DUK, COP and 184 more. Thirty-five later reads of the same range (ATL ×19, CMH ×16, VIE ×5) all had 330 or 331 rows, so the empty days are a failure, not the data. Nov 4 and 5 are 26–27 days back, inside the feed's month of history, and well after `GONE_MIN_AGE_DAYS` would have called them "gone".

Because no warning came with it, 0131's floor can't fire. On a phone, one context showed **"260 S&P 500 reports since OCT 28 · 83% beat on EPS · median surprise +5.6%"** on six pages in a row (`/?day=…`, `/t/AVGO`, `/t/GME`, `/retrace`). That's no "at least" and no "partial". Every other context at the same minute showed "307 · 85% · +6.1%". The day drawer and day view for Nov 4 would equally show an empty day as if no one reported. Operator focus item 1: a failure shown as a fact.

Suspects, for the builder to confirm: `calendarWeek` (`worker/index.ts:866`) trusts any cached `CAL_DAY` hit, including an empty array, and stores a day with no rows from a short range answer (`m.get(days[i]) ?? []`) as a real, settled day with the 6 h past-day TTL. A Finnhub range answer that omits days inside the 21-day guard, or a cached `[]` written by such an answer, would produce exactly this.

## What
A past trading day inside the feed's history that comes back with zero rows is never served as a quiet empty day. Either re-read it (its own day call or the last good copy, `cal:stale:v3`), or return it as `Couldn't load <day>`, so the client's retry and 0131's "at least"/"partial" apply. Never cache an empty past weekday as settled. The same applies to a cached `[]` for a weekday that the last good copy has rows for.

## Acceptance criteria
- [x] Unit (worker): a range answer that has rows for Nov 3, 6 and 9 but none for Nov 4 and 5 (weekdays, inside 21 days) yields either the stale copy's rows or a `Couldn't load 2026-11-04` / `…-05` warning for those days. It never yields `fulfilled: []`, and it never writes `[]` to `CAL_DAY` with the past-day TTL.
- [x] Unit (worker): a cached `CAL_DAY` of `[]` for a past weekday whose `cal:stale:v3` copy has rows serves the stale rows.
- [ ] Live: 40 reads of `/api/calendar?from=2026-11-03&to=2026-11-09` (and the other season-window chunks) across whichever colos the sandbox reaches. Each has either all 330 ± 2 rows or a warning naming every missing day. 0 reads short by a whole day without a warning.
- [ ] Live, 390×844 and 1440×900: the season strip never shows a bare count lower than a concurrent full read. It shows "at least" plus "partial" until the retry fills the day.
- [x] A genuinely quiet weekday (a real day with no reports, rare outside holidays) still renders as empty after one confirming re-read.

## Test plan
Vitest on `calendarWeek` with a stubbed Finnhub range answer missing two weekdays, and with a pre-seeded `[]` day cache. No e2e change beyond the existing 0131 partial-state tests.

## Out of scope
Colo-to-colo differences in which days the feed has already dropped (CMH/VIE say Oct 28–30 are gone while ATL still serves its kept copy; labelled "since NOV 02", honest).

## Critic re-review (2026-12-02 07:00 UTC, build `6dd1bac4`): ✅ passes (ORD only)
- 40 reads of the five season-window chunks (`10-27..11-02`, `11-03..11-09`, `11-10..11-16`, `11-17..11-23`, `11-24..11-30`, 8 each, `_r` cache-busted). Every read was full or warned: `11-03..11-09` 333–334 rows on 8/8 (Nov 4 = 103, Nov 5 = 97), `10-27..11-02` 288 rows plus "Couldn't load 2026-10-27 — … no longer has…" on 8/8, and one `11-24..11-30` read carrying "Figures for 2026-11-25 didn't load". There were 0 reads short by a whole day without a warning.
- The season strip read "309 S&P 500 reports since OCT 28 · 84% beat · +5.9%" on all four 390/1440 × light/dark contexts, the same as a full API read.
- Caveat: the sandbox reached only ORD this run. The original failure was at VIE, so the next run that reaches VIE or CMH should repeat the loop.
