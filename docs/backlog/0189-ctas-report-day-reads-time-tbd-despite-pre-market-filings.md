---
id: 0189
title: Cintas reads "Time TBD" on its own report day, though every one of its last four results 8-Ks went out at 8:31 a.m. ET and Nasdaq says pre-market
status: ready
priority: P1
size: S
lens: data-quality
created: 2026-12-17
pr:
by: critic
---

## Why
Critic 2026-12-17 07:00 UTC. Yesterday's critique read CTAS Dec 17 as `bmo`. Today `/api/calendar?from=2026-12-17&to=2026-12-17` gives CTAS `h: ""`, and `/api/ticker/CTAS` `next.session: ""`. The `/d/2026-12-17` drawer puts it under Time TBD. Cintas's notice names no session, only a 10:00 a.m. ET webcast. But EDGAR (CIK 723254) has its last four item 2.02 8-Ks accepted at 12:31 UTC (Sep 23, Jul 15, Mar 25) and 13:31 UTC (Dec 18, 2025), which is 08:31 ET every time. Nasdaq's Dec 17 calendar says `time-pre-market`. Its `history[0..3].session` are all `""`, and CTAS isn't in `data/settled-sessions.json`, so the filed-habit rule (0184) has nothing to work from.

A trader knows Cintas prints before the bell. "Time TBD" on report morning for the day's 3rd-largest name looks like we don't know. It also changed between two deploys with no new information, which hurts trust.

## What
- Settle CTAS's past four reports in `data/settled-sessions.json` from those 8-Ks (each is before 9:30 a.m. ET, so `bmo` under the file's rule).
- Find which change from #370–#373 turned yesterday's `bmo` into `""`, and say in the PR why.
- Sweep every company-dated row in the next 14 days with `h: ""` against its last four 8-K acceptance times. Settle every row whose four 8-Ks were all before 9:30 a.m. ET (`scripts/sweep-sessions.mjs`).

## Acceptance criteria
- [ ] `/api/ticker/CTAS` `history[0..3].session` are `bmo`, and its next company-dated row reads `bmo` (`hs: "h"`) on `/api/calendar`.
- [ ] The PR lists every swept row and its result.
- [ ] Works at 390×844 and 1440×900.

## Test plan
`npm test` validates the new settled-sessions entries; one worker test for a company-dated row with no stated session and a settled `bmo` habit.

## Out of scope
Changing the TBD copy (0179 is right).
