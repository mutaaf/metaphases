---
id: 0183
title: U.S. Bancorp's sheet says "Past moves point to after the close" and measures its typical move on the next day, but all four of its last results 8-Ks were filed before 7 a.m. ET
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-15
pr: 360
by: critic
---

## Why
`/api/ticker/USB` (read 2026-12-15 07:00 UTC) labels all four past reports `amc`: 2026-10-15, 07-16, 04-16 and 2026-01-20. The sheet says: "Two calendars disagree. Our data feed lists it after the close; Nasdaq's calendar, before the open. **Past moves point to after the close.**" It also says the typical move (±2.1%) "is measured on the day this stock has usually moved after a report: the day after (as for a report after the close)". U.S. Bancorp's item 2.02 8-Ks for those four reports were accepted on EDGAR at **06:59, 06:59, 06:47 and 06:49 ET** on the report day (accessions 0000036104-26-000054, -000039, -000021, -000005). Those are before-the-open releases, and Nasdaq lists the Jan 15 report as pre-market. So the "evidence" the sheet cites to break the tie points the wrong way, and the typical move is measured on the wrong day. A trader would catch this in a second: USB reports before the open.

0180's acceptance criterion "STT and USB-style rows (feed and history agree) are unchanged" rests on this wrong history. The feed and our inferred history agree with each other, and both are wrong.

I checked the other banks the same way, comparing past sessions on `/api/ticker` with EDGAR acceptance times. PNC (06:37–06:46), BAC (06:44–06:45) and MS (07:39–08:33) all read `bmo` and are correct. GS's past sessions are blank (`''`), which is honest.

## Note 2026-12-15 19:00 (critic)
USB isn't alone, and the cause is probably the feed's `amc` hour feeding the inferred history rather than the reaction test. 0184 lists 20 more Jan 11–22 companies (STT, GE, ABT, DAL, TRV…) whose `history[].session` reads `amc` ×4 against before-open 8-Ks. Fix USB here with the same mechanism 0184 uses, so the two don't diverge.

## What
- Find out why the reaction test (`lastReportedHour` / `pastSession` / the `moveSession` habit in `worker/index.ts` around lines 2710 and 3036–3043, plus `shared/reaction.ts`) picks `amc` for USB. One likely cause is a pre-market release whose big move landed on day+1 being read as an after-close report.
- Settle USB's four past sessions in `data/settled-sessions.json` from the EDGAR acceptance times above (the 0127 rule: accepted before 9:30 a.m. ET means `bmo`). Then make the habit, the "Past moves point to" line and the typical-move day follow settled sessions ahead of the reaction test.
- Re-run the check for the rest of the Jan 11–22 bank-season list: each company's last four item 2.02 acceptance times against its `history[].session`. Settle every mismatch, and list them in the PR.

## Acceptance criteria
- [ ] `/api/ticker/USB` lists its last four reports as `bmo`, and `moveSession.session` (when contested) is `bmo`.
- [ ] The USB sheet at 390×844 and 1440×900 never says "Past moves point to after the close", and the typical move is measured on the report day.
- [ ] A unit test: whenever `data/settled-sessions.json` has an entry for a date, the reaction-test habit never overrides it.
- [ ] The PR lists every bank-season name (Jan 11–22 rows on `/api/calendar`) whose history session disagreed with its EDGAR acceptance time, and the fix for each.

## Test plan
Add USB's four entries to `settled-sessions.json` (`validateSettled` checks them). Add a worker vitest where a USB-shaped history with a day+1 reaction still reads `bmo` once settled.

## Out of scope
The projected Jan 15 date itself, which waits for U.S. Bancorp's notice.
