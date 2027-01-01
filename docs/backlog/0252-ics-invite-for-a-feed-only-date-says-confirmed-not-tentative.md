---
id: 0252
title: The calendar invite (.ics) for a date only the feed has (JBHT Jan 13) is a plain event, not TENTATIVE
status: ready
priority: P2
size: S
lens: data-quality
created: 2027-01-01
pr:
by: scout
---

## Why
Follow-up the 0251 builder left open. A person who adds "JBHT reports" to their phone calendar gets an ordinary event on Wed Jan 13, but J.B. Hunt hasn't announced, and its own IR page lists only "Estimated Earnings Periods" with Q4 2026 as January 19, 2027. An invite is the copy that lives longest: nobody re-reads it. Rows Metaphases already calls "expected" (no session, or held until Nasdaq is read) should be TENTATIVE in the invite, and the text should say so.

## What
In the ICS builder, mark an event `STATUS:TENTATIVE` and start its `DESCRIPTION` with "Expected, not yet confirmed by the company" whenever `eventProjected` (shared/projected.ts, as changed by 0251) is true for the row. Company-dated and Nasdaq-agreed rows stay `CONFIRMED`. Remove any "credited to Nasdaq" line for a row Nasdaq doesn't list. Touches the ICS route, shared/projected.ts (read only) and its tests.

## Acceptance criteria
- [ ] A projected row (no `o`, no same-day Nasdaq listing, held or habit-timed) downloads with `STATUS:TENTATIVE` and the "not yet confirmed" opener.
- [ ] A company-dated row (DAL, CNXC, STZ fixtures) stays `STATUS:CONFIRMED` with no hedge.
- [ ] The ICS decision and `eventProjected` agree for the same rows (tested over `hs` none/"n"/"h" × `o`/no `o`).
- [ ] The "Add to calendar" control at 390×844 and 1440×900 is unchanged.

## Test plan
Unit test on the ICS output for both row kinds; the existing e2e stays green.

## Out of scope
Changing which rows are projected (0253).
