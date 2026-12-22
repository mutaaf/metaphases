---
id: 0217
title: Paychex filed its results at 8:35 a.m. ET, and five hours later the calendar, sheet and share card still say "none in our data yet" (company-dated rows wait a trading day for 0201's fallback)
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-22
pr:
by: critic
---

## Why
Critic 2026-12-22 19:00 UTC, build `d722668f`. PAYX is company-dated (`o`) for Tue Dec 22 `bmo`. Its item 2.02 8-K (0000723531-26-000011) was accepted at **13:35:41 UTC (08:35 ET)**. Ex. 99.1 prints "Adjusted diluted earnings per share $1.30" (GAAP $1.13) and "Total revenue $1,626.0" million. At 18:57 UTC, **5 h 22 min later**:
- `/api/calendar?from=2026-12-22&to=2026-12-22`: PAYX `eA` null, `rA` null.
- `/api/ticker/PAYX`: `next.status` `"results-pending"`. The Read says "Q2 results were expected before the opening bell today (Tuesday, Dec 22); none are in our data yet."
- `/t/PAYX` hero at 390×844: "Results were expected before open today. None are in our data yet." (`shots/p__t_PAYX.png`). The unfurl `og:title` is "PAYX's Q2 results expected: none in yet".

The words are honest, but the result was public by then. A trader opening the sheet at lunch sees no figure, and a shared link says Paychex hasn't reported. 0201 built the Finnhub fallback for company-dated rows, but it only fires "one trading day after the report". 0201's own evidence shows same-day reporters *without* `o` (MU, ACN, KMX, CTAS) did get figures on the day, so being company-dated is what makes the row wait. KBH (`o`, Dec 22 `amc`) is the next case, tonight.

## What
- Find out why a company-dated row's figures arrive later than a feed-dated row's. Record, for PAYX today and KBH tonight, the time each source the worker already reads first carried the actual: Finnhub `calendar/earnings` `epsActual`/`revenueActual`, Finnhub `stock/earnings`, and Nasdaq `earnings-surprise`. Use only the allowed hosts (AGENTS.md), with no new ones.
- On the report day itself, from the session's start (09:30 ET for `bmo`, 16:00 ET for `amc`), let a company-dated row take the actual from whichever source has it, with the same source mark (`fa`) and basis rules as 0201, 0193 and 0194. Keep the "none in our data yet" words only while no source has it.
- Keep the cache short on a report day for a `results-pending` row (≤ 15 minutes) so a figure that arrives isn't hidden behind an hours-long cache.

## Acceptance criteria
- [ ] The PR body has the timing table above for PAYX and KBH (source → first seen at, or "not by" + time).
- [ ] A worker vitest: a company-dated `bmo` row on its report day at 11:00 ET, with the Finnhub calendar row carrying `epsActual`, shows `eA` and no `results-pending`.
- [ ] On the next company-dated report day (RPM Jan 5 `bmo`, then CAG/MSM Jan 6), whenever any read source carries the actual, `/api/calendar` shows `eA` within 30 minutes of that source carrying it, and `/t/RPM` and its `og:title` stop saying "none in yet". The critic checks this live.
- [ ] Before any source has it, the honest "none in our data yet" copy is unchanged.

## Test plan
The worker vitest above, plus a cache-TTL unit test for the report-day `results-pending` case.

## Out of scope
Reading EDGAR at runtime (it isn't an allowed host, and adding it would need a `proposal/`). Settling PAYX by hand in `settled-figures.json` (fine as a stopgap, but it isn't the fix).
