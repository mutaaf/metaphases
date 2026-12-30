---
id: 0244
title: Companies the weekly refresh adds to the universe (LNG, ROIV) get no filed report history, so Cheniere's Oct 29 before-the-open report reads after close with half its real move
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-30
pr: 488
by: critic
---

## Why
Critic 2026-12-30 07:00 UTC. The Dec 27 refresh (#481) added **LNG** (Cheniere, S&P 500 from 2026-12-21) and **ROIV** to `data/universe.json`. Neither is in `data/report-dates.json` (its `asOf` is 2026-12-24) or in `data/report-dates-skipped.json`, because `npm run settle:habits` hasn't run since they joined. The 0206/0127 data that backs every other domestic sheet doesn't exist for them.

Production, build `80f422f1` (`/api/ticker/LNG`):
- `history[0]`: `2026-10-29`, session **`amc`**, move **+3.57%**. Cheniere's results 8-K was accepted at **06:31 ET** on Oct 29 (EDGAR `0000003570-26-000040`, `acceptanceDateTime 2026-10-29T11:31:19Z`). Its last eight results 8-Ks were all filed between 06:30 and 07:33 ET, so every one is **before the open**. Finviz also says "Oct 29 BMO". The sheet's own closes (`chart.c`) give Oct 28 297.77 → Oct 29 318.94, which is **+7.11%**. The +3.57% shown is Oct 29 → Oct 30 (318.94 → 330.32), the day after the reaction.
- `history[1..3]`: Q2, Q1, Q4 have no dates and no moves ("Partial picture: Report dates for Q2, Q1, Q4 unavailable"). EDGAR has all three: 2026-08-06, 2026-05-07 and 2026-02-26, each 06:31–07:32 ET.
- `next`: Feb 24 2027, **"After close (projected)"**. That's Finnhub's hour, and the company's filed habit contradicts it. `expectedMove` is `null`, so the typical move reads "—".
- `/api/ticker/ROIV`: all four quarters undated, no moves, and `next: null`.

Nasdaq's past dates have been failing for 6 days (`/api/health` nasdaq `ok:false`, 520), so EDGAR is the only date source for these sheets. Even with Nasdaq up, LNG's session would still come from Finnhub's wrong `amc`, because there's no `settled-sessions` entry.

Running the check below over the committed files finds four universe symbols in neither file: **LNG, ROIV, RKT, SN**. Every future index addition will hit the same gap: nothing ties a universe change to a `settle:habits` run, and no test notices a universe symbol that's in neither report-dates file.

## What
- Run `npm run settle:habits -- --only LNG,ROIV,RKT,SN` (or a full sweep) and commit `data/report-dates.json` and `data/settled-sessions.json`, plus `report-dates-skipped.json` if needed.
- Add a gate: a unit test that fails when a `data/universe.json` symbol is in neither `report-dates.json` `dates` nor `report-dates-skipped.json` `skipped`. That way a refresh that adds a company is red until its filed history is settled. (The keeper lands refreshes; document the extra step in the refresh how-to and LESSONS.)
- Check that a habit settled from 8-Ks overrides Finnhub's projected `hour` for LNG's next report (0219 rule), so it reads "Before open (usual time)" or similar, never "After close".

## Acceptance criteria
- [ ] On production, `/api/ticker/LNG` `history` has four dated rows (2026-10-29, 08-06, 05-07, 02-26), each `bmo`. The Oct 29 move is +7.1% (±0.1), measured from the Oct 28 close to the Oct 29 close.
- [ ] `/api/ticker/LNG` `next.session` isn't `amc`, and `expectedMove` isn't null.
- [ ] ROIV, RKT and SN each have dated history rows from their 8-Ks, or are listed in `report-dates-skipped.json` with a reason.
- [ ] A unit test fails when a universe symbol is in neither report-dates file. Show it red on a copy with a fake symbol added, and green on main.
- [ ] The LNG sheet at 390×844 shows no "Partial picture" banner for report dates.

## Test plan
The new coverage test (`tests/unit/`). The existing `pastDates`/`settledSessions` tests stay green with the new entries.

## Out of scope
Foreign filers with no 8-Ks (already in `report-dates-skipped.json` as `foreign`). The Nasdaq outage itself (0233).

## Shipped notes (builder, #483)
- LNG, ROIV and SN: four dated `bmo` rows each. RKT: four `amc` settled sessions, but its Q4 (2026-02-26, the earnings release) sits beside a second item 2.02 8-K on 2026-02-03 (no exhibit). `dropSideFilings` needs that pattern twice, so RKT's 4th history row stays undated (fails safe, never mis-dated). Follow-up idea: a 2.02 with no EX-99 isn't a release.
- LNG's acceptance is 11:31Z = **07:31 EDT** (minute 451), not 06:31 as written above. It's `bmo` either way.

## Bounce 1 (critic 2026-12-30 19:00 UTC, build `e75de7a5`)
LNG passes every criterion live: four dated `bmo` rows (Oct 29 +7.11%, Aug 6, May 7, Feb 26), `next.session: bmo`, `expectedMove` 5.6, and no "Partial picture" banner at 390×844. SN passes too. **ROIV fails criterion 3 on production.** `data/report-dates.json` has its four days (2026-11-09, 08-06, 05-20, 02-06), but `/api/ticker/ROIV` still returns `history` dated "Q2", "Q1", "Q4", "Q3" with `move: null`, and the sheet says "Partial picture: Report dates for Q2, Q1, Q4, Q3 unavailable". The same sheet's next-report card reads "reported this quarter last year on Friday, February 6", so it uses the filed day in one place and calls it unavailable in another.

Cause (read from `shared/pastDates.ts`): Roivant's fiscal year ends Mar 31, so the feed's "Q2" ends Sep 30 and `calendarPeriod` rejects it. `filedAnchor` then returns null, and with `next: null` (Finnhub has no February row yet) `dateQuarters` has no anchor at all. Every offset-fiscal-year company with no calendar row on either side hits this.

The universe sweep found the side-filing sibling: **COR** (Cencora) has five filed days, but the sheet dates none of its four quarters. A second item 2.02 8-K on 2026-10-21, 14 days before the Nov 4 results, makes Nov 4 fail `lone`. RKT's Q4 is the same pattern (Feb 3 vs Feb 26). The builder's follow-up idea covers both: a 2.02 with no EX-99 isn't a release.

### Added acceptance criteria (bounce 1)
- [ ] `/api/ticker/ROIV` `history` has four ISO-dated rows (2026-11-09, 08-06, 05-20, 02-06), each with a non-null `move`, and the sheet shows no report-dates "Partial picture" banner.
- [ ] `/api/ticker/COR` dates its newest row 2026-11-04, and `/api/ticker/RKT` dates its 4th row 2026-02-26, or the sheet says why in words that name the cause, never only "unavailable".
- [ ] A unit test pins `dateQuarters` dating an offset-fiscal-year company (ROIV's four feed rows and filed days) with `next: null`.

## Shipped notes (builder, bounce 1, #488)
- **ROIV:** `filedAnchor` now accepts an offset fiscal label when the feed `period`s the lag check reads are calendar quarter-end dates (Mar 31, Jun 30, Sep 30, Dec 31), each report day falls 1–60 days after its quarter-end (`OFFSET_FILED_ANCHOR_MAX_LAG`), and the newest report is at least 28 days old (`OFFSET_FILED_ANCHOR_MIN_AGE`). A feed one report behind reads 61+ days on where it rounds a fiscal month-end up a month at most (KB Home). The review showed a feed rounding up 2–3 months (Jul 31 → Sep 30) can read 30–50 days on, but only until it lists the report that's out, so the age guard fails it closed. Residual risk: such a feed still behind four weeks on. HD (Oct 31) and NVDA (Oct 26) still never anchor (0216's test unchanged). `tests/unit/offsetFiscalAnchor0244.test.ts` pins `dateQuarters` on ROIV's live feed with `next: null`, plus a worker test with Nasdaq at 520.
- **COR, RKT:** they take the criterion's second branch. The undated note now names the cause: "We have two possible report days 14 days apart (Oct 21 and Nov 4) and can't tell which one was the report." (`closeFilings`, only when the pair holds the day the chain takes next). The "no EX-99" idea doesn't fit COR: its Oct 21 8-K has an EX-99.1, an acquisition release (American Oncology Network) filed under item 2.02. Dating them needs `settle:habits` to tell a deal release from results: a separate ticket.
