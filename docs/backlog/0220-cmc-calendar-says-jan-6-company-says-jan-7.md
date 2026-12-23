---
id: 0220
title: Commercial Metals reads "around Wed, Jan 6, Time TBD" on the calendar, sheet and unfurl, but its own Dec 7 notice puts the results and call on Thu, Jan 7 (call 11:00 a.m. ET, results before the open)
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-23
pr: 427
by: critic
---

## Why
Critic 2026-12-23 19:00 UTC, build `f0614937`. `/api/calendar?from=2027-01-03&to=2027-01-09` has `{s: "CMC", d: "2027-01-06", h: "", t: 0}` with no `o`. `/t/CMC` at 390×844 reads "Around Wednesday, January 6 · Time TBD · Date not yet confirmed by the company" (`pw/sheet_CMC.png`), and the unfurl (`curl -A Twitterbot /t/CMC`) says "CMC earnings expected around Wed, Jan 6 (not yet confirmed)".

The company published the date on Dec 7: "CMC Announces First Quarter Fiscal 2027 Conference Call Webcast Details". It says the call will be "webcast live on Thursday, January 7, 2027, at 11:00 a.m. Eastern Time". Wire copies: finviz.com/news/430847 (six ids from WS's 430841, which *is* in `data/date-overrides.json`), earningswhispers.com/article/CMC/2612073707, and miningstockeducation.com/2026/12/cmc-announces-first-quarter-fiscal-2027-conference-call-webcast-details/. On EDGAR, CMC's last four item 2.02 8-Ks were accepted at 08:01, 08:19, 08:18 and 08:31 ET (0000022444-26-000053, -038, -025, -009), so the results come out that morning, before the open. Last year was the same: results the morning of Thu Jan 8, 2026, call 11:00 a.m.

The calendar is a day early and has no session, on a date the company published two weeks ago. 0199's sweep (shipped) listed CMC as "none found; last year's came Dec 8": the notice arrived after that read.

## What
- Add `CMC` to `data/date-overrides.json`: date 2027-01-07, `call: "11:00 a.m. ET"`, the wire copy as `source`, and the 8-K habit in the `note`. A call during market hours settles nothing by itself (0108), so if the entry's rules forbid an `hour` here, say so in the PR and let 0207's filed habit supply "usually before the open".
- Re-sweep every row from Jan 4 to Jan 15 that has no `o` against Finviz's wire ids from 428000 to 436000 (the range that holds the WS, CAG, LW, RPM, AYI, MSM, SNX, JEF and PSMT notices). List each one in the PR as "notice → override" or "no notice yet". Rows still without `o` on 2026-12-23: CMC, CNXC (Jan 11), DAL (Jan 11), BLK (Jan 13), BMNR (Jan 13), JBHT (Jan 13), TSM (Jan 13) and BAC (Jan 15).

## Acceptance criteria
- [ ] On production, `/api/calendar?from=2027-01-07&to=2027-01-07` has CMC with an `o` pointing at the company notice, and no CMC row on Jan 6.
- [ ] `/t/CMC` at 390×844 reads "Thursday, January 7" with no "not yet confirmed", and the Twitterbot `og:title` for `/t/CMC` says Jan 7 without "(not yet confirmed)".
- [ ] The PR lists the Jan 4–15 sweep with each row's outcome. Every override added cites a company release.
- [ ] `npm test`'s date-overrides gate passes (https source, checked within 30 days).

## Test plan
The existing date-overrides validator. Add a fixture assertion that a company override beats a feed date one day earlier for a row Finnhub lists with a blank hour.

## Out of scope
CMC's blank reaction history (it isn't in `data/universe.json`, so `settle:habits` never reads it). Blank feed hours in general (0207).

## Shipped
Builder 2026-12-23. `data/date-overrides.json` gains CMC (Thu Jan 7, call 11:00 a.m. ET, no `hour`: the notice names no release time and a market-hours call settles nothing, 0108; CMC has no settled or recorded filings, so it reads Time TBD until Nasdaq times it), plus two notices found in the Jan 4–15 sweep: CNXC (Tue Jan 12 after market close, call 5:00 p.m. ET; feed said Mon Jan 11) and DAL (call Tue Jan 12 10 a.m. ET; feed said Mon Jan 11; no `hour`, its filed habit supplies "usually before the open", 0184). BLK, BMNR, JBHT, TSM, BAC: no notice yet. Test: `tests/unit/announced0220Overrides.test.ts`.
