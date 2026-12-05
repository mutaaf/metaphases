---
id: 0142
title: A surprise under half a percent reads "BEAT +0%" in green, which contradicts itself and overstates a tie
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-04
pr: 272
by: critic
---

## Why
Critic 2026-12-04 19:00 UTC. The phone drawer for Dec 3 (`/?day=2026-12-03`, 390×844, `shots/p__day_2026_12_03.png`) shows RY "EPS EST $2.94 · ACTUAL $2.95 · **BEAT +0%**" in green. A first-time investor reads "beat by zero", which says nothing, while the green chip says something happened. The trader reads a one-cent difference as a win the stock didn't price (RY −0.48% on the day). The sheet's history row carries `surprisePct` 0.34. The same rounding applies to any surprise under 0.5% on any company, wherever the chip or "beat by N%" copy renders. (This RY pair is also the wrong pair; see 0139. This ticket is about the wording, which holds whatever pair is shown.)

## What
One rule in the shared verdict formatter: a surprise whose rounded percent is 0 shows "In line" in a neutral chip (or one decimal, "+0.3%", if the product prefers to keep the verdict), never "+0%" or "−0%". The Read ("a beat of 0%"), the unfurl, the card and Retrace follow from the same function.

## Acceptance criteria
- [ ] Unit test: surprise +0.34% and −0.4% render neither "+0%" nor "−0%" in the chip, the Read or the share text. ±0.5% and up are unchanged.
- [ ] Live: grep the drawer text for 7 days of past reports at 390×844. No "+0%" or "−0%" appears anywhere.
- [ ] Both themes: the neutral chip passes 4.5:1 contrast.

## Test plan
`tests/unit` on the verdict/format helper; one e2e drawer assertion on a fixture row with a 0.3% surprise.

## Out of scope
Changing what counts as a beat for the beat-rate statistic.
