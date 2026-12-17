---
id: 0189
title: Cintas reads "Time TBD" on its own report day, though every one of its last four results 8-Ks went out at 8:31 a.m. ET and Nasdaq says pre-market
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-17
pr: 377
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

## Resolution
**What turned `bmo` into `""`:** no change in #370–#373. Cintas's notice names no session and its 10:00 a.m. ET webcast settles none (0108), so on Dec 16 the row's `bmo` was Nasdaq's day listing, filled by `companyDayFill` (`hs: "n"`). That fill stops on the report day itself by design (0039: Nasdaq's guess mustn't set when results are due), so at 00:00 UTC Dec 17 the row went blank. Production's Nasdaq was also failing (health: `api.nasdaq.com 520`).

**Fix:** `data/settled-sessions.json` now holds Cintas's last five results 8-Ks (Dec 17 8:32 a.m. ET, then 8:31 a.m. ET on Sep 23, Jul 15, Mar 25 and Dec 18, 2025), all `bmo`. `applyFiledHabit` now also fills a company-dated row with no stated session from the company's filed habit (`hs: "h"`, the usual time), from the day before through report day until figures land. It doesn't fill an evening habit beside a market-hours call.

**Sweep** (`node scripts/sweep-sessions.mjs 2026-12-17 2026-12-31 --all`, production, 14 rows): CTAS was the only row with `h: ""`, and it is settled (bmo, 4/4 8-Ks before 9:30 a.m. ET). Every timed row matched its 8-Ks: DRI, GIS, ACN, FDS, FCEL, KMX, PAYX, CCL and WGO are bmo, matching their filings. NKE, MU and KBH are amc, matching their evening filings. BB is amc against mixed filings, which is its own notice (0188). 0 contradictions.
