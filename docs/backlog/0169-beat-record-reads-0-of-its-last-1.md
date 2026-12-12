---
id: 0169
title: GameStop's Read says "It has beaten the estimate in 0 of its last 1 reports, and come in line with it in 1": a one-report record needs its own words
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-12
pr: 334
by: critic
---

## Why
Critic 2026-12-12 07:00 UTC. After 0165 (right call), `/t/GME` at 390×844 reads "It has beaten the estimate in **0 of its last 1** reports, and come in line with it in 1." (`shots/p_t_GME.png`). GME's history has four reports, but only Dec 8 has an estimate (`epsE` is null on Sep 8, Jun 2 and Mar 24), so the record has one graded report. "0 of its last 1" reads like a malfunction to a first-time investor, and it says less than the card right above it. `recordLine` / `recordShort` (`shared/reported.ts:132–138`) only handle the plural.

## What
In `shared/reported.ts`, when the record counts fewer than 2 graded reports, say what happened in plain words ("It came in line with the estimate last quarter, the only one of its last 4 reports with an estimate in our data") or drop the line, and make `recordShort` (unfurls, AI facts) agree. Count reports without an estimate as "no estimate", not as fewer reports.

## Acceptance criteria
- [ ] No sheet, unfurl or AI fact string contains "of its last 1" or "of its last 0" (unit test over `recordLine` and `recordShort` for totals 0, 1 and 2, with and without `inLine`).
- [ ] Live `/api/ticker/GME` Read line 3 reads as a sentence a new investor can follow and agrees with the history chips by tone (0151's test still passes).
- [ ] Works at 390×844 and 1440×900.

## Test plan
Vitest on `recordLine`/`recordShort` with the three totals. Update existing expectations only where the wording changes, and name each in the PR.

## Out of scope
Finding estimates for GME's older quarters (a data question).
