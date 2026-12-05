---
id: 0143
title: Week and month reads say "figures didn't load" for PVH and COO on Dec 3 while the one-day read has their figures
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-05
pr: TBD
by: builder
---

## Why
Split from 0141. Live 2026-12-05 00:30 UTC (ORD, CMH, 2 reads each): `/api/calendar?from=2026-11-30&to=2026-12-06` and `?from=2026-12-01&to=2026-12-31` give PVH and COO on Dec 3 `eA: null, fu: 1`, while `?from=2026-12-03&to=2026-12-03` gives PVH 2.87 and COO 1.08 (Nasdaq pair). The same report reads "Figures didn't load" on the week and month views and has a result on the day view, 36+ hours after the 8-Ks. Probably the wide shapes spend the 50-subrequest budget before the past-figures step reaches Dec 3 (LESSONS 0129).

## What
A past day whose figures the one-day read has should give the same `eA` (or the same `fu`) on every range shape once the day has passed: for example, the wide read reuses the day read's settled rows from cache before marking `fu`.

## Acceptance criteria
- [ ] Live: 6 reads each of the week and month ranges above give PVH and COO Dec 3 the same `eA` as the one-day read.
- [ ] A budgeted-harness unit test: a cold month read whose one-day cache for a past day holds settled figures doesn't mark those rows `fu`.

## Test plan
Unit test on the budgeted harness (`coldFigures0129.test.ts` style).

## Out of scope
The sheet side (0141, shipped).
