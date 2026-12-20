---
id: 0209
title: JPMorgan published its Jan 14, 2027 report date (results about 6:45 a.m. ET) in May 2025, but the grid and sheet still say "expected around … not yet confirmed"
status: ready
priority: P1
size: S
lens: data-quality
created: 2026-12-20
pr:
by: critic
---

## Why
Critic 2026-12-20 19:00 UTC. `/api/ticker/JPM` `next` is `{date: 2027-01-14, session: bmo, hs: "h", projected: true}`, and the unfurl and sheet treat the date as the feed's projection. The company announced it in "JPMorganChase Announces Conference Calls to Review First Quarter Second Quarter Third Quarter and Fourth Quarter 2026 Earnings" (Business Wire, 2025-05-21; copy at `www.financialcontent.com/article/bizwire-2025-5-21-jpmorganchase-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2026-earnings`): the call is Thursday, January 14, 2027 at 8:30 a.m. ET, with results at about 6:45 a.m. ET. The date and session happen to match, but "not yet confirmed by the company" is false, and it's the first report of bank season, four weeks out. Focus (2): company-published dates override the feed.

Banks that publish a year's schedule ahead are the easiest wins of the season, and the `o` mark is what tells a trader the date is safe to plan around.

## What
Add JPM to `data/date-overrides.json` with the company source, `hour: "bmo"`, `call: "8:30 a.m. ET"`, and today's `checked`. In the same PR, check whether C, WFC, BAC, GS, MS, BK, PNC and USB have published their January dates on their own IR sites or wire notices, and add any that have (company releases only, per the file's rule).

## Acceptance criteria
- [ ] `/api/calendar?from=2027-01-11&to=2027-01-15`: JPM on Jan 14 with `h: "bmo"` and `o` set to the company source.
- [ ] `/api/ticker/JPM` `next.projected` is false and `next.confirmed` is the source. `/t/JPM` og:title reads "JPM reports Thu, Jan 14 before the open".
- [ ] The PR lists each bank checked, with its company source or "no notice yet".
- [ ] `npm test` (override validation) passes.

## Test plan
The existing `date-overrides.json` validation covers the entry. No code change.

## Out of scope
Automatic discovery of annual schedules.
