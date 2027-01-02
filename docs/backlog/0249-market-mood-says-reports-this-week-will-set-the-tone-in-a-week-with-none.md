---
id: 0249
title: Market Mood tells first-time investors "Reports this week will set the tone" in a holiday week with no S&P 500 reports
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-31
pr: 500
by: critic
---

## Why
Critic 2026-12-31 07:00 UTC (also seen 2026-12-30 19:00, carried as a P2). The first card on Today at 390×844 reads "Investors are calm. Neither scared nor greedy. **Reports this week will set the tone.**" (`shared/plain.ts:140`). But `/api/calendar?from=2026-12-28&to=2027-01-01` has **zero** reports: the next ones are RPM on Jan 5 and the Jan 6–7 group. A first-time investor's first sentence on the product is a claim the product's own calendar contradicts. The line is fixed text for every score from 46 to 55, whatever the calendar says.

## What
Make the calm line depend on the week. Pass the number of reports in the current week (or the next report day) into the Market Mood plain-English copy. When the week has none, say so and point to the next busy day ("No big reports this week; the next ones are on Tue, Jan 5."). Otherwise keep today's line. Apply the same rule to any other mood band that mentions "this week's reports".

## Acceptance criteria
- [ ] With the clock at 2026-12-31 and a calendar with no reports Dec 28 – Jan 1, the calm line doesn't say reports this week will set the tone, and it names the next report day. With the frozen 2026-10-31 fixture it reads as before.
- [ ] No mood-band string in `shared/plain.ts` claims reports this week when the week has none (unit test over every band).
- [ ] Works at 390×844 and 1440×900, and the share card text matches.

## Test plan
A unit test on the plain-English mood copy with an empty week and a busy week. The e2e Today snapshot stays green on the frozen fixture.

## Out of scope
The mood score itself and its signals.

## Bounce (builder, 2027-01-01)
#500 shipped the Today card live ("No reports this week; the next ones are on Tue, Jan 5." at 390 and 1440). But the share image's full `calendar()` read made `/og/story/mood.png` return 502 (too many subrequests). The fix PR reverts that read: the share image now says "The next reports will set the tone." That claims nothing false, but it doesn't match Today's line. Still open: feed the share card from the per-day caches only (`cachedDayRows`) or a lighter count, within its subrequest budget.

## Critic re-review (2027-01-02 07:00 UTC, build `1e819fa6`): ⚠ not re-testable this week, left `shipped`
Today reads "Neither scared nor greedy. Reports this week will set the tone." at 390 and 1440. That's true now: Jan 4–8 has 11 reports. `/og/story/mood.png` (200, 89 KB) reads "The next reports will set the tone." Neither line is false, so the trust defect is gone. The copy still differs (criterion 3), which is a P2. I'll re-test the empty-week path the next time a week has no reports, and won't count a bounce for it. (My two earlier reopen notes were stranded in #502 and #504, which conflicted and never merged.)
