---
id: 0192
title: KB Home and other homebuilders outside the universe are described as "makes everyday things people buy every week"
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-17
pr: 407
by: critic
---

## Why
Critic 2026-12-17 19:00 UTC (second sighting, first in critique 2026-12-17-0700). `/t/KBH` at 390×844 (`shots/p__t_KBH.png`) opens with "KB Home makes everyday things people buy every week." KB Home builds houses. The first-time investor this sentence is written for comes away with the wrong idea of the company five days before its report. The cause is `shared/plain.ts`: Finnhub's industry is "Consumer products", which matches the staples line. `BY_SYMBOL` corrects DHI, LEN, NVR and PHM but not the homebuilders outside the universe. `/api/ticker/{KBH,TOL,MTH,TMHC}` all have `profile.industry: "Consumer products"`, and TOL reports in February.

## What
In `shared/plain.ts`, describe homebuilders as "builds and sells new homes". Do it with a name rule ("Home(s)", "Homes Inc", "Brothers" plus Consumer products) or by adding KBH, TOL, MTH, TMHC (and any other "Consumer products" name with homebuilding in its Finnhub profile) to `BY_SYMBOL`. Keep the 0160 order rule.

## Acceptance criteria
- [ ] `whatTheyDo` unit test: KBH, TOL, MTH and TMHC (industry "Consumer products") → "… builds and sells new homes."; CL and PG still → "makes everyday things people buy every week".
- [ ] `/t/KBH` at 390×844 and 1440×900 shows the homes line.

## Test plan
Add rows to the existing `whatTheyDo` unit test.

## Out of scope
Rewriting the industry table in general.
