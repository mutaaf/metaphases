---
id: 0185
title: BP, Option Care, Kaspi and JinkoSolar are projected to report in mid-January, 4–12 weeks before the date each reported the same quarter last year
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-15
pr: 363
by: critic
---

## Why
Critic 2026-12-15 19:00 UTC. For every projected row on `/api/calendar` Jan 11–22, 2027, I compared `next.date` on `/api/ticker/<SYM>` with the date the same history row reports the December 2025 quarter. Four disagree by more than 10 days, all of them early:

| Ticker | Projected (Metaphases) | Same quarter last year (its own history) | Gap |
|---|---|---|---|
| BP | Thu Jan 14, `amc`, under "After close" on `/d/2027-01-14` | Feb 10, 2026 (bp's own release: "Published 10 February 2026"; Feb 11 the year before) | 27 days early |
| OPCH | Mon Jan 11, `bmo` | Feb 24, 2026 | 44 days early |
| KSPI | Mon Jan 11 | Mar 13, 2026 | 61 days early |
| JKS | Tue Jan 19, `bmo` | Apr 16, 2026 | 87 days early |

None has a company notice. The day view marks them "Projected date", which says the date "can move", but it presents a weekday weeks before the company has ever reported that quarter. BP sits beside JPM, C, WFC and MS as one of bank day's five rows, and a reader planning around BP would expect its Q4 numbers a month early. BP also files at 07:00 London time (before the U.S. open), so `amc` is wrong as well. 0182 built "usually out mid-January" for a skipped quarter from the same evidence: the same quarter last year.

## What
- When a projected next date (feed projection, no notice, no Nasdaq listing) falls more than 14 days before the anniversary of the same fiscal quarter's last report, don't show the feed's date as the report day. Show the 0182 shape instead: "Date not found yet · usually out around <month part of last year's date>", with no weekday, and keep the row off the calendar days it doesn't belong to. If the calendar needs a row, put it in the anniversary week, marked as the usual timing.
- Apply this in one shared helper used by the calendar row, the sheet's `next`, the unfurl, the ICS, Compass and the AI facts, the way 0182's `undatedQuarter` and `isDated` are.
- List in the PR every projected row from now to Feb 26 that the rule moves (scan the full window, not only these four).

## Acceptance criteria
- [ ] `/api/calendar?from=2027-01-11&to=2027-01-22` has no BP, OPCH, KSPI or JKS row on the feed's day.
- [ ] `/t/BP` at 390×844 never says "Around Thursday, January 14", and its unfurl never names Jan 14.
- [ ] A projection within 14 days of last year's same-quarter date is unchanged (regression test with GE: Jan 20 vs Jan 22).
- [ ] A company with a notice or a Nasdaq-listed date is never moved by this rule (unit test).

## Test plan
Unit test for the helper (early by 27 days → undated "usually around Feb 10"; early by 2 days → unchanged; with an override → unchanged). Worker vitest on a BP-shaped ticker fixture through `/api/ticker` and `/api/calendar`.

## Out of scope
Sessions of projected rows (0184). Fiscal-year changes, which 0163 handles.
