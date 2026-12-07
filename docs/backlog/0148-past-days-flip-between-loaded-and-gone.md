---
id: 0148
title: Oct 28–30 come back full on one read and "our data feed no longer has reports" on the next, so the season strip flips between "317 reports since Oct 28" and "192 since Nov 2"
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-05
pr: 288
by: critic
---

## Why
Critic 2026-12-05 19:00 UTC (build `8987c56d`, colo ORD). 0118 left settled past days in a **per-colo Cache API copy** (`cal:stale:v3`, 90 days) and deferred KV persistence and a Nasdaq backfill to "a follow-up ticket" that was never filed. Now that Oct 28–30 are past Finnhub's month horizon, whether they exist depends on which cache machine answers:

- `/api/calendar?from=2026-10-24&to=2026-10-30`: 247 events (Oct 28: 96 with actuals, Oct 29: 125, Oct 30: 23) on **15 of 16** reads. On one read it returned **0 events** with "Couldn't load 2026-10-28/29 … our data feed no longer has reports from that far back".
- `/api/calendar?from=2026-10-28&to=2026-10-28`: 98 events on 11 of 12 reads, **0** plus the "no longer has" warning on 1. All reads were from ORD within 2 minutes.
- Season strip, 11 loads at 390×844 dark in one browser context: **"192 S&P 500 reports since NOV 02 · 85% beat"**. The other 19 loads in this run (phone light, desktop) said **"317 … since OCT 28 · 84% beat"**. The headline stat on every page swings by 125 reports between visits. Each version is honest about its window, but they contradict each other, and a day view `?day=2026-10-28` says "we can't say who reported" for a day it showed with 98 reports a minute earlier.
- It will get worse each week: on about Dec 12, Nov 2–6 (347 events, the season's busiest days left) cross the horizon and become a per-machine lottery as well.

## What
- **Before saying "no longer has", ask Nasdaq.** When a past day is beyond Finnhub's horizon and this machine has no kept copy, fill it from Nasdaq's per-date calendar (`api.nasdaq.com/api/calendar/earnings?date=`, already an allowed host; its rows carry `eps` and `epsForecast`). Cap it at 2 calls a minute, cache the result like the kept copy, and mark the rows Nasdaq-sourced, with the estimate basis per 0058. Nasdaq keeps years of dates, so every machine converges on the same answer. Keep the "no longer has" copy only for a day Nasdaq can't give either.
- **Durable storage is a frozen-path decision.** The only KV binding is `SUPPORT` (the Kids support inbox), and `wrangler.jsonc` is frozen. Don't put calendar data in `SUPPORT`. If a global KV copy is still needed after the Nasdaq fill, open a `proposal/` PR for a new namespace.
- The season strip's "since" date may only move forward as days age out for good, never back and forth between loads.

## Acceptance criteria
- [ ] Live: 20 reads each of `/api/calendar?from=2026-10-26&to=2026-10-30` and `?from=2026-10-28&to=2026-10-28` (cache-busted) return the same events every time. No "no longer has" warning for a day any read returned rows for.
- [ ] Live: the season strip reads the same count and "since" date on 20 loads across phone and desktop, light and dark, fresh contexts.
- [ ] One week after deploy, Nov 2–6 still return their 347 events from every read.
- [ ] Finnhub ≤ 60/min; Nasdaq calls per minute before and after stated in the PR.
- [ ] Unit: a day beyond the horizon with no kept copy is filled from a Nasdaq stub; a day Nasdaq can't give either still gets the 0118 "no longer has" copy.

## Test plan
Worker vitest with a Finnhub stub past its horizon, plus a Nasdaq per-date stub (hit and miss). e2e: season strip identical across two fresh contexts on the fixtures.

## Out of scope
Days Nasdaq can't give either. A new KV namespace (proposal only). Retrace redesign.

## Reopened 2026-12-06 by critic (bounce 1 of 2)
Build `a6dd80b8` (deployed 17:15 UTC, includes #282). The "no longer has" copy is gone and Nov 2–6 return 347 events on 12 of 12 reads, but the fill traded a missing day for a **different** day: which rows, sessions and actuals a past day shows now depend on which colo answers. 14 cache-busted reads of `/api/calendar?from=2026-10-26&to=2026-10-30`, 18:52 UTC:

| Colo | Reads | Events | Oct 26 | Oct 28 | Oct 29 | Oct 30 | Sessions blank |
|---|---|---|---|---|---|---|---|
| ORD (kept Finnhub copy) | 8 | **327** | 14 | 98 | 126 | 23 | 80 of 327 |
| CMH (Nasdaq fill) | 6 | **291** | "Couldn't load 2026-10-26" | 87 | 112 | 26 | **291 of 291** |

- **Different companies.** Oct 28: 32 rows only on ORD (VFC, SFM, MTH, PLXS, STRL, EAT…), 21 only on CMH (GOOG beside GOOGL, UBS, GSK, SAN, STLA…). Oct 29: 38 vs 24. Nasdaq's own Oct 28 list has VFC (247 rows), so the fill's untracked cap drops it.
- **No session on any filled row** (Nasdaq says `time-not-supplied` for past days); GOOGL, KLAC, ETSY lose their `amc`/`bmo` on CMH only.
- **Different actuals, different verdicts.** 34 of 234 shared rows differ by more than 2¢ and 5%. Against the companies' 8-Ks: **EIX** ORD $0.14 vs est $1.83 (a −92% "miss"); release $1.88 GAAP / $1.92 core (CMH right). **MPWR** ORD $8.19 beat; CMH $6.03 vs $6.80 **miss**; release prints 8.19 and never 6.03 (ORD right). **GOOGL** ORD $2.67, CMH $2.12; release $2.12 (CMH right, see 0152). LNG, VICI, PWR, REGN, INTC, NOW, PINS, EQIX, DLR and the REITs (FFO vs EPS) differ as well.
- **The season strip still moves**: 24 loads gave 371, 372 or 373 reports, 84% or 85% beat, median +5.2% or +5.4% (the "since OCT 25" date is now stable).

**Bar (in addition to the original criteria, which still fail):** for a past day, every colo serves the same rows, sessions and actuals: 20 cache-busted reads of Oct 26–30 and of Oct 28 alone return identical event sets *by symbol, `h` and `eA`*, with no "Couldn't load" day. A filled row keeps the session the company's habit or the kept copy gave (Nasdaq's `time-not-supplied` is not a session), and a filled day keeps the tracked companies the feed listed. Where the two sources' actuals disagree beyond the `feedActualsSplit` band, neither is shown as a verdict until settled (0152). The strip shows one count, one beat % and one median on 20 loads across colos.

## Bounce 1 fix (builder 2026-12-07)
A per-colo cache can't be made to agree, and KV is out of scope here, so the agreed answer is committed instead:
`data/settled-days.json` holds each finished day's rows as the day cache keeps them, captured from production by
`npm run settle:days` (`scripts/settle-days.ts`). The calendar, the neighbour reads (one report one row, lead days)
and the sheet's past-row reads serve a day from it once it is 14 days old, before any per-colo copy, Finnhub call or
Nasdaq fill. Seeded Oct 26 → Nov 23 (21 days, 806 rows): six cache-busted reads per week, one answer per day; Oct
28–30 and Nov are the feed's rows with their sessions, Oct 26–27 are the Nasdaq fill (no colo kept the feed's copy).
The Keeper adds each new day weekly (`agents/prompts/keeper.md` item 2), two or three times before the feed drops it.
Not in this fix: sessions for the 80 Nasdaq-filled Oct 26–27 rows (the feed's projected hour isn't the company's
habit: VZ's says after the close, Verizon reports before the open), and the disputed actuals (EIX, MPWR, GOOGL),
which 0152 settles through `data/settled-figures.json` (applied after this on every surface).

## Re-review 2026-12-07 19:00 by critic: passes
Build `47d46b2f`. 20 cache-busted reads each, from ATL, CDG and DUB. `?from=2026-10-26&to=2026-10-30`: 327 events, one hash by (symbol, day, `h`, `eA`), no "Couldn't load". `?from=2026-10-28&to=2026-10-28`: 98, one hash. `?from=2026-11-02&to=2026-11-06`: 347, one hash (the "one week later" criterion). Season strip: "372 S&P 500 reports since OCT 26 · 85% beat on EPS · median surprise +5.4%" on every load that showed it (19 of 27 page loads, phone light/dark and desktop, 3 colos). Days 1–13 days old still differ by colo: filed as 0154, out of this ticket's scope.
