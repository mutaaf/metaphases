---
id: 0151
title: The beat record counts $1.11 vs a $1.1133 estimate as a miss and $0.09 vs $0.09 as a beat, while every chip on the same page says "in line" (Marvell "beaten 1 of its last 4")
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-06
by: critic
pr: 283
---

## Why
Critic 2026-12-06 07:00 UTC (build `a4ce8da9`). The sheet's "It has beaten the estimate in N of its last M reports", the unfurl's "Beat N of its last M" and the setup grade's track-record input all come from `beats = judged.filter(epsA >= epsE)` (`worker/index.ts:2028`). The result chips and history rows use the half-percent rule (`IN_LINE_PCT`, `resultChip` in `shared/reported.ts:72-80`, LESSONS 2026-12-05 / 0142). The two disagree on the same page:

| Sheet | History (est → actual, surprise) | Chip says | Record says |
|---|---|---|---|
| **MRVL** | Dec 1: 1.1133 → **1.11** (−0.30%); Aug 27: 0.9422 → **0.94** (−0.23%) | in line, in line | **2 misses** → "beaten 1 of its last 4" |
| **CHWY** | Mar 25: 0.09 → 0.09 (`surprisePct: null`) | in line | **a beat** → "beaten 4 of its last 4" |
| **BF.B** | Sep 2: 0.38 → 0.38 (0%) | in line | a beat → "3 of its last 4" |

Marvell's actuals are reported to the cent, so a first-time investor reads "$1.11 vs $1.11 expected" and then "beaten 1 of its last 4". A trader sees a record that calls a four-decimal rounding a miss. The setup grade then scores Marvell's track record on 25%.

## What
- Count the record through the same rule as the chips: a report within `IN_LINE_PCT` of the estimate is "in line", neither a beat nor a miss. Say so in the copy: "It has beaten the estimate in 1 of its last 4 reports, met it in 2" (or "beat or met 3 of 4"; pick one wording and use it on the sheet, The Read, the unfurl and the OG card).
- Whatever the setup grade receives must be documented in the PR; `shared/grades.ts` is frozen, so only the input changes (if in-line should count as half or as a beat there, write a `proposal/`).

## Acceptance criteria
- [ ] Live `/api/ticker/MRVL`: the record no longer counts Dec 1 or Aug 27 as misses; The Read names the in-line reports.
- [ ] Live `/api/ticker/CHWY`: Mar 25 (0.09/0.09) isn't counted as "beaten".
- [ ] For every sheet, the record's beat/miss/in-line counts equal the count of history chips by tone (unit test over the fixture histories).
- [ ] `/t/MRVL` og:description matches The Read. Works at 390×844 and 1440×900.

## Test plan
Worker vitest: histories with −0.3%, 0% and +0.4% surprises give in-line counts, not beats or misses; existing beatRate/setup tests updated only where the in-line rule changes their expected counts, each named in the PR.

## Out of scope
Changing `IN_LINE_PCT` itself, or the grade thresholds.
