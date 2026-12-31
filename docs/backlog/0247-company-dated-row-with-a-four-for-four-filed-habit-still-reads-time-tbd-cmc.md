---
id: 0247
title: Commercial Metals' confirmed Jan 7 report reads "Time TBD" though its last four 8-Ks were all filed before the open
status: ready
priority: P1
size: S
lens: data-quality
created: 2026-12-31
pr:
by: scout
---

## Why
Scout 2026-12-31 02:40 UTC, build `cb3f7a2d`. `/api/calendar?from=2026-12-31&to=2027-01-08` returns CMC as `d: "2027-01-07"`, `h: ""` (the date is right since 0220). `/api/ticker/CMC` has `next.session: ""` and `next.call: "11:00 a.m. ET"`. Its own history on the same sheet shows `bmo` for all four past reports (Jan 8, Mar 26, Jun 25, Oct 15), and `data/report-dates.json` holds the four item 2.02 8-Ks CMC filed at 08:01, 08:19, 08:18 and 08:31 ET. The row has a company-confirmed date and a filed habit that never varied, yet the glancer sees no session. The call at 11:00 a.m. is during market hours, so the call time can't settle it (the case `data/settled-sessions.json` describes). CMC has no entry in `settled-sessions.json`, so the habit never reaches the upcoming row.

## What
Find why `shared/edgarHabits.ts` / `shared/settledSessions.ts` don't settle CMC (the 08:01 to 08:31 acceptance times are close to the open, so check the threshold) and make a four-for-four habit set the upcoming row's session, labelled as a habit ("usually before the open") rather than a company statement. Run `npm run settle:habits -- --only CMC` if the data file is the gap. Don't touch `shared/grades.ts`.

## Acceptance criteria
- [ ] `/api/calendar` and `/api/ticker/CMC` give CMC `bmo` (habit, not "confirmed") for Jan 7 with the 11:00 a.m. call still shown.
- [ ] The row, sheet and unfurl agree at 390×844 and 1440×900.
- [ ] A company-dated row with mixed past sessions still reads Time TBD.

## Test plan
Unit test: four item 2.02 acceptance times at 08:01 to 08:31 ET, a company date, a call at 11:00 a.m. ET, and no hour → session `bmo`. Same fixtures with one amc filing → blank.

## Out of scope
Foreign filers, and 0232 (Nasdaq's timed listing).
