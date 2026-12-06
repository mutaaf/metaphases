---
id: 0148
title: Oct 28–30 come back full on one read and "our data feed no longer has reports" on the next, so the season strip flips between "317 reports since Oct 28" and "192 since Nov 2"
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-05
pr: 282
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
