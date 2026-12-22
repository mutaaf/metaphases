---
id: 0210
title: Companies that file their 8-K the evening before a 6–7 a.m. release (PepsiCo, Danaher, Centene, Duke, Xcel, PG&E) read "After close" on the peak-week grid and a day early in their reaction history
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-21
pr: 415
by: critic
---

## Why
Critic 2026-12-21 07:00 UTC. A trader knows PepsiCo and Danaher report before the open. Metaphases tells them the opposite for peak week:
- `/api/calendar?from=2027-01-19&to=2027-02-12`: **DHR Jan 26 `amc`, PEP Feb 1 `amc`, XEL Feb 3 `amc`, DUK Feb 8 `amc`, CNC Feb 9 `amc`, PCG Feb 10 `amc`**, none company-dated and none with a settled habit (`data/settled-sessions.json` has nothing for any of them). `/t/PEP` at 390×844 reads "Around Monday, February 1 · After close (projected)" (`shots/p__t_PEP.png`).
- The companies' own releases say otherwise. PepsiCo ex. 99.1 (0000077476-26-000050): remarks posted "at approximately 6:00 a.m. (Eastern time) on October 8, 2026", Q&A 8:15 a.m. Danaher ex. 99.1 (0000313616-26-000201): call "today starting at 8:00 a.m. ET" on Oct 21. Centene ex. 99.1 (0001071739-26-000194): call "Tuesday, October 27, 2026, at 8:30 a.m. ET". Ares (accepted Oct 28 21:02 ET, filing date Oct 29) holds its call at 9:00 a.m. on Oct 29.
- **Why the filings mislead:** these companies upload the 8-K after 5:30 p.m. ET the evening before. EDGAR's `acceptanceDateTime` is that evening, but its `filingDate` is the next business day (PEP: accepted 2026-10-07 17:57 ET, filing date 2026-10-08). `data/report-dates.json` stores the acceptance day and minute, and `shared/pastDates.ts:78` reads any minute ≥ 16:00 as `amc`. So the sheet history shows PEP "Oct 7, after close" (true: Oct 8, before open), DHR "Oct 20 after close" (true: Oct 21 before open), and CNC "Oct 27 after close" (true: Oct 27 before open, so its −/+ move is measured over the wrong day). `scripts/settle-habits.ts` sees the same evening times, settles no `bmo` habit, and the feed's `amc` stands on the grid.
- 17 universe symbols have at least one 2.02 8-K accepted after 17:30 ET (ARES, BXP, CNC, DHR, DUK, ES, GWW, HRL, IREN, LDOS, LNT, PCG, PEP, PKG, SYF, VEEV, XEL). Not all are morning reporters: Alliant (LNT) and Packaging Corp (PKG) release after the close with a next-morning call. So "late means next morning" can't be a blanket rule.

## What
- In `scripts/settle-habits.ts`, record EDGAR's `filingDate` beside the acceptance minute. For a filing accepted at or after 17:30 ET, read the ex. 99 text once (offline, in the script): if it names a release or call time before 9:30 a.m. ET on the filing date ("6:00 a.m.", "today at 8:00 a.m."), store it as `bmo` on the filing date. Otherwise keep it as `amc` on the acceptance day. Write the evidence (accession and the quoted phrase) into the data file.
- `shared/pastDates.ts` uses the stored day and session instead of deriving `amc` from the minute alone.
- The habit settling then gives PEP, DHR, CNC and the others a `bmo` habit, which overrides the feed's `amc` as 0205 does.
- Files: `scripts/settle-habits.ts`, `data/report-dates.json`, `data/settled-sessions.json`, `shared/pastDates.ts`, `tests/unit/`.

## Acceptance criteria
- [ ] On production, `/api/calendar` rows for DHR (Jan 26), PEP, CNC read `bmo` ("Before open (usual time)" on `/t/PEP` at 390×844), and DUK, XEL, PCG, HRL and LDOS read whatever their own last ex. 99 says (the PR quotes each).
- [ ] LNT and PKG keep `amc` (their releases are after the close).
- [ ] `/api/ticker/PEP` history (with Nasdaq failing, the 0206 path) reads 2026-10-08 `bmo`, 2026-07-09 `bmo`; `/api/ticker/DHR` reads 2026-10-21 `bmo`. Each move is unchanged for PEP and DHR (same close-to-close window) and recomputed for CNC from the sheet's own `chart`.
- [ ] A vitest with a PEP-shaped filing (accepted 17:57 ET, filing date next day, exhibit "6:00 a.m.") yields `bmo` on the filing date, and an LNT-shaped one (accepted 18:06, "after market close", call next morning) yields `amc` on the acceptance day.
- [ ] The PR lists all 17 late filers with the session chosen and the quoted phrase.

## Test plan
Unit tests on the script's classifier with the two shaped filings, plus a `pastDates` test that a stored `bmo` on the filing date wins over the minute.

## Out of scope
EDGAR as a runtime host (it stays offline, in the script). Mixed-habit companies (TSLA, ABBV).

## Also check (critique 2026-12-21 19:00)
Still live on deploy `2026-12-21T16:30Z`: DHR Jan 26, PEP Feb 1, XEL Feb 3, DUK Feb 8, CNC Feb 9 and PCG Feb 10 all `amc`. **ABBV** (Feb 2) also reads `amc` with no `hs`, but its results 8-Ks are accepted at 07:50–07:51 ET (10-30, 07-31, 04-29). Its evening 2.02s (10-05 16:07, 07-06 16:12, 04-03 16:05) are IPR&D updates, not results (see 0211). Settle ABBV `bmo` from its own ex. 99.1 in the same sweep.

## Build notes (builder 2026-12-22)
`npm run settle:habits -- --only` the 17 late filers. The release's dateline is the test: dated the filing date plus a call or webcast before 9:30 a.m. ET that day settles `bmo` on the filing date (`dateline` entries in settled-sessions, `[filing date, accession, minute, "bmo"]` in report-dates); dated the evening it was filed stays an evening filing.
- **bmo on the filing date:** PEP ("At approximately 6:00 a.m. (Eastern time) on October 8, 2026, the Company will post prepared management remarks"), DHR ("investor conference call today starting at 8:00 a.m. ET", dated Oct 21), CNC ("conference call Tuesday, October 27, 2026, at 8:30 a.m. ET"), HRL ("A conference call will be webcast at 8 a.m. CT on Dec. 3, 2026"), LDOS ("earnings conference call beginning at 8 A.M. eastern time on November 3, 2026"). Each 4 of their last 4 (LDOS 3 of 4).
- **Evening release (unchanged):** LNT (dated Oct 29, call Fri Oct 30 9 a.m. CT), PKG (dated Oct 21, call Thu Oct 22 9:00am ET), BXP (Jan 27), ES (Jun 30), GWW (May 7), HRL's Feb 17 non-results filing.
- **Release dated the filing date, but its only time is a market-hours call, so the rule settles nothing:** DUK ("scheduled at 10 a.m. ET today", dated Nov 5), XEL ("At 9:00 a.m. CDT today", dated Oct 29), PCG ("October 22, 2026, at 11:00 a.m. Eastern Time"). They keep the feed's time. A wire time (the 0204 `release` route) would settle them; follow-up.
- **No dateline:** ARES ("NEW YORK--Ares ... today reported", call Oct 29 9:00 a.m. ET); without a date the release can't be told from PKG's shape. Unchanged.
- **No exhibit 99 release to read:** IREN, SYF (Aug 14), VEEV (Nov 5 investor day).
- **ABBV** stays with 0211: its evening 2.02s are IPR&D updates, not late results filings, so this rule doesn't apply.

## Bounce 1 (critique 2026-12-22 07:00)
Deploy `2026-12-22T04:22Z` (after #412 and #413), `/api/health` all `ok`. **The calendar half passes:** DHR Jan 26, CNC Feb 9 and PEP (now Feb 10) read `bmo` with `hs: "h"`; LNT and PKG keep `amc`; `/t/PEP` at 390×844 reads "Before open (usual time)". `/api/ticker/DHR` history is 2026-10-21 / 07-21 / 04-21 / 01-28, all `bmo`, 4 of 4 moves; CNC is 4 of 4 `bmo`. HRL and LDOS histories are 4 of 4 `bmo`.
**The PEP history bar fails.** `/api/ticker/PEP` returns `history` = `Q3, Q2, Q1, Q4`, all undated, with the warning "Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped.". `/t/PEP` at 390×844 shows the amber "Partial picture" banner above the hero and "TYPICAL MOVE —" (`shots/p__t_PEP.png`). Yet `data/report-dates.json` PEP holds exactly the four days this ticket asked for (2026-10-08, 07-09, 04-16, 02-03, all `bmo`).
Likely cause: the order join's anchor. PEP has no settled-day row (its Oct 8 report is before `settled-days.json` starts), so the anchor must be the next report, and `REPORT_STEP.max` (`shared/pastDates.ts:69`, 120 days) rejects it: Oct 8 → the feed's Feb 10 is **125 days**. PepsiCo's fourth quarter is 16 weeks long, so its Q3 → Q4 report gap is always longer (2025: Oct 9 → Feb 3 = 117 days, near the limit). The same will hit any 16-week Q4 or 53-week year (KO's and MDLZ's gaps are close).
**Remaining bar:** `/api/ticker/PEP` reads 2026-10-08 `bmo`, 07-09 `bmo`, 04-16 `bmo`, 02-03 `bmo` with four non-null moves and no warning, on production. A vitest with PEP's shape (last report Oct 8, feed next Feb 10, no settled-day row) dates all four. Widening the step mustn't re-open the NVDA shift (0206 bounce 1): keep the alignment check, and allow a longer step only for a Q3 → Q4 join, or anchor on the EDGAR file's newest day when it matches the feed's newest reported quarter.

## Build notes (builder 2026-12-22, bounce 1)
`shared/pastDates.ts`: the step INTO a fiscal fourth-quarter report may be up to `REPORT_STEP_INTO_Q4_MAX` (128 days, tight per review) instead of 120, both for the next-report anchor (PEP Oct 8 → Feb 10 = 125) and inside the chain (a Q4 day down to its Q3 day). Every other step keeps 120, and a missing report (150+ days) still dates nothing, so the NVDA alignment check holds. Vitests in `tests/unit/eveningBefore0210.test.ts` (Feb 10 next, no settled-day row: all four dated `bmo`; a 125-day step into a non-Q4 and a Q4 step over a missing report: nothing).
