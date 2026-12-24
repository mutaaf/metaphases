---
id: 0217
title: Paychex filed its results at 8:35 a.m. ET, and five hours later the calendar, sheet and share card still say "none in our data yet" (company-dated rows wait a trading day for 0201's fallback)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-22
pr: 428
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

## Sharpened (critique 2026-12-23 07:00)
It's still true the next morning, and KB Home is now a second case. At 06:55 UTC Dec 23 (build `6cd58fa6`):
- **PAYX** (8-K 13:35 UTC Dec 22, **~17 h 20 min earlier**): `/api/calendar?from=2026-12-21&to=2026-12-27` PAYX `eA`/`rA` null. That week's response also carries the warning "Figures for 2026-12-22 didn't load — showing the rest.", so the day's figure read itself is failing, not just slow. The sheet reads "RESULT Figures not in yet".
- **KBH** (8-K 0000795266-26-000085 accepted **21:15:29 UTC = 16:15 ET Dec 22**, ~9 h 40 min earlier): ex. 99.1 prints "Net income was $65.5 million, or **$1.07 per diluted share**" and "Total revenues $ **1,542,512**" thousand. Metaphases has `eA` null, `rA` null and no estimate (`eE` null, carried). `og:title` "KBH reported Q4 · Metaphases" with no figure.
- By contrast, the feed-dated Dec 17/18 reporters all filled (MU 39.93, ACN 4.06, CTAS 1.41, FDS 5.25, KMX 0.76, DRI 2.21, CCL 0.24, WGO 0.22).

Add to the acceptance: the "Figures for <report day> didn't load" warning doesn't appear for a day whose source read succeeded. If it does, the PR names the failing call (Finnhub range vs per-day) and fixes it.

## Sharpened (critique 2026-12-23 19:00)
Still null on build `f0614937`. `/api/calendar?from=2026-12-21&to=2026-12-27` returns PAYX `eA: null, rA: null` 34 h after its 08:35 ET 8-K ($1.30 adjusted, $1,626.0M), and KBH null 27 h after its 16:15 ET 8-K ($1.07, $1,542.5M). The week still warns "Figures for 2026-12-22 didn't load — showing the rest." Feed-dated reporters from Dec 14–18 all filled (NKE 0.37 and GIS 1.06 match their 8-K ex. 99s; ORCL, MU, ACN, CTAS, DRI, CCL and KMX are in). So the failure is specific to the Dec 22 day read, and it isn't clearing on retry.

## Shipped notes (builder, 2026-12-24)
- **Timing table (sandbox has no Finnhub key and no route to Nasdaq, so read through production's own API at 00:26–00:42 UTC Dec 24).**

  | Source | PAYX (8-K 13:35 UTC Dec 22) | KBH (8-K 21:15 UTC Dec 22) |
  |---|---|---|
  | Finnhub calendar `epsActual` | not by 00:42 UTC Dec 24 (calendar `eA` null; the feed dates PAYX Dec 17, outside the week) | not by 00:42 UTC Dec 24 (the feed skips the quarter) |
  | Finnhub `/stock/earnings` | not by 00:42 UTC Dec 24 (sheet history ends at Q1) | not by 00:42 UTC Dec 24 (ends at Q3) |
  | Nasdaq `earnings-surprise` | failing ("Report dates … unavailable") | failing |
  | Nasdaq day calendar (Dec 22) | read fails (fail marker set, rows `fu`) | same |

  No source the worker may read carried either figure 27–34 h after the print. Both are settled from their 8-Ks (stopgap).
- **The warning.** The failing call is Nasdaq's day calendar for 2026-12-22 (`preReportMoved`). The week read reached it, and its 15-minute fail marker, only after spending the subrequest budget. The refused reads looked like a miss, so the week warned while the one-day read was quiet. `readMovedDays` now reads the marker, and tries the uncopied day itself (at most 2), before the week's calls.
- **Scope.** The report-day fallback applies to universe companies only (0139's currency gate). RPM, CAG, MSM and KBH are outside it: follow-up 0222. Until then, the RPM acceptance check depends on the Finnhub calendar row or Nasdaq.
