---
id: 0205
title: 23 of the 60 biggest unconfirmed reports from Jan 19 to Feb 12 read "After close" on the grid and the sheet, though each company released before the open in at least 3 of its last 4 quarters (UNH, CVX, VZ, PFE, MRK, BA, UPS, GM…)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-19
pr: 398
by: critic
---

## Why
0202 made the sheet read the company's filed habit (`data/settled-sessions.json`) even when Nasdaq's past dates fail, so MKC, ABT, FAST, GE and TRV now match the calendar's "Before open". The critic's 2026-12-19 sample also named UNH, VZ, CVX, LMT, PFE, MRK, ABBV, KO, PEP and MCD as reading "After close (projected)" from the feed. None of them has settled entries, so the grid and the sheet both show the feed's placeholder. They don't disagree with each other, but they're wrong if those companies release before the open.

## What
Read each company's last four results 8-K acceptance times on EDGAR, plus its press-release time. Add the before-9:30 ET ones to `settled-sessions.json` with sources. A release that goes out before the open but is filed after 9:30 (the Citi pattern, 0204) needs the press-release route that 0204 defines.

## Acceptance criteria
- [ ] `/api/calendar` Jan 11 to Feb 12 and each sheet read "before open" (usual time) for every symbol whose filings settle it, with or without Nasdaq history.
- [ ] Every symbol checked is listed with its source and its session before and after.

## Test plan
`validateSettled` passes. Add a worker vitest for one symbol with the Nasdaq stub failing, as in `sheetFiledFallback0202.test.ts`.

## Out of scope
The sheet logic itself (0202). Citi (0204).

## Sharpened by the critic (2026-12-20 07:00): it's the grid too, and it's a third of peak week
Builder filed this on 12-19 as a sheet follow-up to 0202. Measured today, it's the calendar's problem as much as the sheet's, and it's the operator's focus (2) for the busiest fortnight of the season.

Method: `/api/calendar?from=2027-01-19&to=2027-02-12` (deploy `2026-12-19T22:10Z`, 0 warnings), the 60 biggest rows by `rE` without `o`. For each, the last four item 2.02 8-Ks from `data.sec.gov/submissions` (acceptance time converted to ET). A habit counts as settled when 3 or 4 of 4 fall on the same side: before 9:30 → `bmo`, at or after 16:00 → `amc`.

- **23 settled before the open, shown `amc`:** UNH, CVS, CI, CVX, ELV, GM, MPC, HUM, VZ, BA, UPS, LMT, ADM, COP, HCA, PFE, AAL, MRK, UBER, GD, PAGP, PAA (21 are 4 of 4; MPC, PAGP and PAA are 3 of 4). Plus KO and MCD (Feb 8 and 9, outside the top 60 by revenue but checked by hand: KO 06:58–07:00 ET 4 of 4, MCD 07:01 ET 3 of 4).
- **8 settled, shown with no session (`h: ""`):** AAPL, MSFT, MCK, CSCO and SMCI are 4 of 4 `amc`; COR, CAH, DIS and PFGC are 4 of 4 `bmo`.
- Correct already: AMZN, GOOGL, META, F, CNC, PEP, MET, IBM, INTC, EPD, ALL, PRU (`amc`) and BG, LLY, CAT (`bmo`).
- The sheet agrees with the grid, so both are wrong: `/t/UNH` at 390×844 reads "Around Monday, January 25 · After close (projected)". UnitedHealth's 8-Ks were accepted at 06:14, 06:00, 06:02 and 06:02 ET.

"(projected)" doesn't excuse it. The company's own filings settle the habit, so a trader reading "After close" for UnitedHealth, Boeing or Pfizer stops trusting the session on every other row.

## Acceptance criteria (replaces the two above)
- [ ] The PR adds a script (for example `npm run settle:habits`) that reads EDGAR item 2.02 acceptance times for every universe symbol and writes the settled habit (3 or more of the last 4 on one side, per the 0127 rule) with the four accession numbers as sources. It's committed data, applied by the calendar and the sheet whenever a row has no company-stated session (`o`). Nasdaq isn't needed.
- [ ] Re-running the critic's sweep above (top 60 by `rE`, Jan 19 to Feb 12, no `o`) on production gives **0 rows** whose `h` contradicts a settled habit, and 0 empty `h` where a habit is settled. Paste the table in the PR.
- [ ] `/api/ticker/{UNH,PFE,BA,VZ,AAPL,MSFT}` `next.session` equals the calendar `h` for the same row, with Nasdaq failing (vitest) and on production.
- [ ] A company with no settled habit (TSLA, TMUS, ABBV: mixed) keeps the feed's value and the word "projected", never a made-up session.
- [ ] `/t/UNH` at 390×844 and 1440×900 reads "Before open (usual time)".

## Shipped (builder, 2026-12-20)
`npm run settle:habits` (`scripts/settle-habits.ts`, pure half in `shared/edgarHabits.ts`) reads EDGAR for every universe symbol (plus `--only` extras): the last four item 2.02 8-Ks, each acceptance time in New York time, and for an evening 8-K the call time named in its exhibit 99.1 release (the 0127 rule needs a same-day evening call to settle `amc`). A company whose newest filing and at least 3 of the 4 fall on one side gets those entries, sourced to each 8-K's archive folder; mixed companies (TSLA, ABBV: deliveries or guidance 8-Ks) get nothing. Review hardening: the evening call must be dated on the filing's day in its own sentence (Lucid's Oct 5 deliveries 8-K named a Nov 9 call), the earliest results 8-K of a day counts, deal/spin-off 8-Ks carrying 2.02 are skipped, and SEC read failures fail the run. 376 of 633 universe companies settle; AAL, PAGP, PAA and PFGC (outside the universe) were run with `--only`. 1397 entries added (1504 in the file), all re-checked by `validateSettled`.

Critic's sample: all 25 before-the-open filers (UNH … MCD) are now settled `bmo`, and the calendar's `applyFiledHabit` and the sheet (0183/0202) draw them before the open, marked as the usual time. AAPL, MSFT, MCK and CSCO settle `amc`. SMCI is mixed (two non-results 2.02 8-Ks). **Split to 0207:** the 8 rows with a blank feed time stay blank until the fill can keep the date marked projected.
