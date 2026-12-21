---
id: 0209
title: JPMorgan published its Jan 14, 2027 report date (results about 6:45 a.m. ET) in May 2025, but the grid and sheet still say "expected around … not yet confirmed"
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-20
pr: 409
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

## Shipped (builder 2026-12-21)
Each bank checked, read 2026-12-21:
- **JPM**: Thu Jan 14, results ~6:45 a.m. ET, call 8:30 a.m. ET. Business Wire copy of the May 21, 2025 notice (financialcontent).
- **C**: Thu Jan 14, results ~8 a.m. ET, webcast ~11 a.m. ET. Citi's own press release on its 2025–2026 schedule ("4Q26 – Thursday, January 14, 2027"); its investor events page lists the same call.
- **WFC**: Thu Jan 14. Wells Fargo's Feb 20, 2026 notice (Business Wire copy). No time named, so no `hour` and no `call`: the calendar takes the settled 8-K habit (`hs: "h"`, 0189), and the sheet says "usually before the open". Its phase icon on the sheet, Watchlist and Check stays unknown, which is pre-existing behaviour for every company date without a session (0212).
- **MS**: Thu Jan 14, results ~7:30 a.m. ET, call 9:30 a.m. ET. morganstanley.com, Feb 19, 2026.
- **BNY** (BK is now BNY): Fri Jan 15, results ~6:30 a.m. ET, call 11:00 a.m. ET. PR Newswire copy of the Aug 4, 2026 notice. **The feed had Mon Jan 11 with no time.**
- **USB**: Fri Jan 15, before the open, call 11 a.m. CT. Business Wire copy of the Nov 24, 2026 notice.
- **GS**: Tue Jan 19, results ~7:30 a.m. ET, call 9:30 a.m. ET. goldmansachs.com (Dec 2025 notice). **The feed had no Q4 2026 row at all** (its next GS row was Apr 12).
- **BAC**: no notice yet; no entry.
- **PNC**: already dated by 0200.

Every entry was read 2026-12-21, so the 30-day gate holds through Jan 20. Each entry stays active until 14 days after its date, so **0196 must re-read all seven between Dec 30 and Jan 20**, or CI turns red on Jan 21 (each note says so).
