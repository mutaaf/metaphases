---
id: 0240
title: The 2027 FOMC dates are the Fed's old tentative list: June is a week off and July to November are missing
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-29
pr: 473
by: scout
---

## Why
Scout 2026-12-29. `shared/market.ts` `FOMC` carries four 2027 meetings, all `tentative: true`: Jan 27, Mar 17, Apr 28 and **Jun 16**. `/api/macro` serves exactly those, so the economic strip shows a rate decision on a day with none, and from Jul 2027 on shows no FOMC at all (the strip then reads as a quiet stretch, a failure shown as a fact). The Fed's press release of 2026-11-12 (https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm) published a *revised tentative* 2027 schedule of Tuesday-Wednesday meetings: Jan 26-27, Mar 16-17, Apr 27-28, **Jun 8-9**, Jul 27-28, **Sep 14-15**, Oct 26-27, **Nov 16-17**, then Jan 25-26 2028. Decision days are the second day, except the Oct 26-27 meeting, which "is dedicated to the discussion of broad monetary policy strategy issues" (no decision announced). The Jun 16 date came from the earlier schedule (which also had a Dec 7-8 meeting that is now Nov 16-17). CLAUDE.md says `shared/market.ts` is updated yearly; this is that update, and it's overdue because the Fed moved dates.

## What
In `shared/market.ts`, replace the 2027 FOMC rows with the Fed's list: decision days 2027-01-27, 03-17, 04-28, 06-09, 07-28, 09-15, 11-17 (and 2028-01-26 if the horizon reaches it). Do not add Oct 27 as a "rate decision" (it is a strategy session: either omit it or add it only with copy that says no decision is announced; omit is fine). Read https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm for which meetings carry the Summary of Economic Projections (the press release doesn't say) and set `sep` only from that page; leave `tentative: true` on every 2027 row (the Fed says dates stay tentative until confirmed at the preceding meeting) and make sure the tentative wording still shows. Check every consumer of `FOMC` (`worker/index.ts` `macro()`, `shared/macroGap.ts` `macroUnpublishedRange`, `src/lib/brief.ts`, `aiContext.ts`, the ICS export if any) still behaves with the new dates: `macroUnpublishedRange` ends at "the day before the next FOMC", so its end date for the current gap must stay correct (next FOMC is still Jan 27).

## Acceptance criteria
- [ ] `/api/macro` (fixture or unit) lists FOMC on 2027-06-09, 07-28, 09-15 and 11-17, and no longer on 2027-06-16.
- [ ] Every 2027 FOMC row still reads tentative; the 2026 rows are untouched.
- [ ] The Jan 4–8 and Jan 20–27 macro-gap behavior is unchanged (`macroGap` tests pass).
- [ ] The Oct 26-27 strategy meeting is never presented as a rate decision.
- [ ] Works at 390×844 and 1440×900 (a June 2027 month view shows the Jun 9 FOMC chip without horizontal scroll).

## Test plan
Unit: a `fomc2027` test that pins the decision dates above and fails if a date moves without this list changing, plus `macroGap` regression for the Jan gap. E2E: unchanged unless an existing spec pins Jun 16.

## Out of scope
FRED-sourced jobs/CPI/retail dates (still unpublished past Dec 23, shown by 0166's gap line). Fetching the Fed schedule at runtime (no new hosts).
