---
id: 0163
title: FedEx's sheet projects a "Q3 2027" report on Mar 17 after the company moved its fiscal year to December
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-11
pr: 346
by: scout
---

## Why
FedEx changed its fiscal year end from May 31 to December 31, effective June 1, 2026 (10-K for FY2026 and the July 2026 8-K with recast financials). The seven months from June to December 2026 are one transition period reported on a Form 10-KT, and calendar-year quarters start in 2027. FedEx has no December release this year, which the calendar rightly shows (no FDX row in Dec 14–19).

Live check, 2026-12-11: `/api/ticker/FDX` says `next: {date: "2027-03-17", quarter: 3, year: 2027, projected: true, periodEnd: "2027-09"}` and the Read says "FedEx Corp's Q3 report is expected around Wednesday, Mar 17 ... Wall Street expects $4.69 a share, versus $3.74 last quarter." That date and label come from the old May-year habit (a December report, then March). The next real report is the one covering the period ending Dec 31, 2026, which sources put around Feb 2, 2027 (not confirmed by the company), and its quarter label and comparison are not "Q3 2027". A glancer is told a date, a quarter and a comparison the company has not given, and may plan around the wrong week.

## What
- Detect a fiscal-year change generically: when the company's own filings (Nasdaq's quarter labels or the feed's `periodEnd`) show the latest reported period end moving off the old cycle by more than a month, stop projecting `next` from the habit gap. Show the sheet's next report as "date not announced yet" with no quarter label, no `epsE`/`revE` comparison against "last quarter", and a one-line plain-English note: "FedEx changed its fiscal year to end in December, so its next report isn't on the old schedule."
- Add a `data/` override entry (same mechanism as 0150/0156) so FDX shows the company's date as soon as FedEx announces it; until then, none.
- Sweep `data/universe.json` for any other name whose `periodEnd` pattern broke this year (write the list in the PR body; fix only FDX here, file the rest).
- Files: the projection code in `worker/` (where `projected: true` is built), `shared/` Read text builder, tests.

## Acceptance criteria
- [ ] `/api/ticker/FDX` (fixture) has `next.projected` with no `quarter`/`year`, no `epsE` shown as a comparison against "last quarter", and the Read says the date isn't announced and why.
- [ ] A company that simply skipped a quarter's habit (normal case) still projects as before; a regression fixture proves AAPL/COST unchanged.
- [ ] Calendar, sheet, share card and `/t/FDX` og text agree (no "Q3 2027", no Mar 17).
- [ ] Works at 390×844 and 1440×900: the sheet's header chip reads "Date not announced", no layout overflow.
- [ ] Loading / partial states: if Nasdaq is down, the existing "figures not in yet" wording still applies.

## Test plan
Unit: a fiscal-year-change fixture (period ends May → Aug → Nov, then a gap to Dec 31) asserts no habit projection; normal-cadence fixtures unchanged. e2e: FDX sheet at 390×844 shows the note and no Q3 label.

## Out of scope
Guessing Feb 2 as a date. Only a company-published date may appear (AGENTS.md invariant).

## Shipped (builder, 2026-12-14)
- `shared/fiscalChange.ts`: `cycleShift` spots quarter ends that moved onto another cycle. It snaps ends to their month, so a 52/53-week first-week end isn't a change, and needs three steady ends before the change. `offCycle` drops a feed row (no company date, no figures) that lands more than 35 days after the new cycle's next report, i.e. the next quarter end plus the last reporting lag. FDX: Dec 31 + 28 d = Jan 28, so Mar 17 is 48 days late.
- `data/fiscal-changes.json`: FDX, from its Sep 30 10-Q ("On June 1, 2026, FedEx changed its fiscal year end from May 31 to December 31"), until 2027-03-31. Its projected feed rows are left off the calendar (range, pad and day share), the watchlist next dates and the ICS feed, which can't see quarter ends. A company date in date-overrides.json still shows: when FedEx dates the Dec 31 quarter, add it there.
- The sheet: `next: null`, `fiscal: { note, source }`, a "Date not announced" card with the note and the filing link, and the Read line in place of 0141's "isn't known yet".
- Sweep: not run. The feed's quarterly series needs a Finnhub key the sandbox lacks, and 633 production sheet reads would spend the live key's budget. The generic rule covers any such company on its sheet. The calendar needs an entry per company.
- Self-review fixes:
  - A detected change must be recent (at most 4 new-cycle ends).
  - Nothing is dropped once the new cycle's expected report has passed (the series lags).
  - The generic drop needs a projected row, and the calendar honours `fh`.
  - The generic note is worded as evidence ("quarters in our data moved off their old schedule"), never as the company's act.
- Known limit: with Nasdaq down, the generic rule falls back to a 45-day lag and would keep FDX's Mar 17. The curated entry covers FDX.
