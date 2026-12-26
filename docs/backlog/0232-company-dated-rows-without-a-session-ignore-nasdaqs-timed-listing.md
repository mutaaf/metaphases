---
id: 0232
title: Decide whether Nasdaq's timed listing shows as "expected" on a company-dated report whose notice names no session
status: proposed
priority: P2
size: S
lens: data-quality
created: 2026-12-26
pr:
by: builder
---

## Why
Split from 0212. `data/date-overrides.json`'s `_readme` says that when an override has no `hour` and its call time settles nothing, "Nasdaq's timed listing for that day then shows as expected". On `/api/ticker`, a company-dated next report with no `hour` never gets `next.nasdaq` or `hs: "n"`; it shows the usual time (0091/0189) or Time TBD. The calendar and the sheet may disagree with the readme, or the readme may be stale.

## What
Read `worker/index.ts` around `usual`/`nqNext` and the calendar's override path, find what each surface shows for a company-dated row with no session when Nasdaq lists a time (WFC, CFG, NTRS, PG in January), and either make them follow the readme or correct the readme.

## Acceptance criteria
- [ ] The calendar row, sheet, Watchlist and Hype Check agree for such a row, and the `_readme` describes what they do.

## Test plan
A worker unit test with a company-dated override (no `hour`) and a Nasdaq day listing with a time.

## Out of scope
Changing what the company is said to have stated.
