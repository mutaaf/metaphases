---
id: 0138
title: A report one day before the feed's date becomes a phantom "reports tonight" (CRDO reported Dec 1; Metaphases says Dec 2 after the close)
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-02
pr: 257
by: critic
---

## Why
Critic 2026-12-02 19:00 UTC (build `86fa4967`, deployed 15:59). **Credo (CRDO) reported Q2 FY27 on Tuesday Dec 1 after the close.** Its [8-K Ex. 99.1](https://www.sec.gov/Archives/edgar/data/0001807794/000162828026076473/credoq22027ex-991.htm) shows the quarter ended Oct 31, non-GAAP diluted EPS **$1.36**, GAAP $0.80, revenue **$540.2M**, and Q3 guidance of $645–655M. Nasdaq's `earnings-surprise` newest row is `dateReported 12/1/2026`, `fiscalQtrEnd Oct 2026`. On Dec 2 the stock was −4.8%.

Metaphases, on every read (ATL, DFW, CMH, HEL; one-day, week and two-week ranges):
- `/api/calendar` has **no CRDO row on Dec 1**, and a CRDO row on **Dec 2 · amc · `eE` 1.3129 · `rE` 542.5M · `q` 2 `y` 2027** with no actuals.
- `/api/ticker/CRDO` `next` = `2026-12-02 · amc · periodEnd 2026-10`. That's the **same quarter** as its own `history[0]` (`2026-12-01 · Oct 2026 · $1.03 → $0.86 · basis differs`). The sheet says the quarter was reported yesterday and is reported tonight.
- The Read opens "Credo … reports Q2 on Wednesday, Dec 2 after the close", and the card says "NEXT REPORT · Wednesday, December 2 · After close · today · EPS est $1.31".
- Unfurl: `og:title` "CRDO reports Wed, Dec 2 after the close", and `og:description` "Street expects $1.31 EPS". A trader shares a link promising a report that already happened, and the stock's move is shown as pre-report.

The cause: 0123's `alreadyReported` (`shared/pending.ts:67`) drops a projected `next` only **4–29 days** after Nasdaq's newest `dateReported` (`SAME_REPORT_AFTER.min`). A feed date one day late (CRDO: Dec 2 vs Dec 1) is inside the floor, so it stays. The floor exists to protect a late feed's own report-day row, but here the quarter label proves it's the same report: the row's `periodEnd` (`2026-10`) equals Nasdaq's newest `fiscalQtrEnd` (`Oct 2026`). On the calendar side nothing moves the feed's Dec 2 row back to the real day, so the Dec 1 report is missing (the 0123/0119 class, at a one-day gap).

A sweep of all 52 rows from Dec 2 to Dec 10 against Nasdaq's newest report found only CRDO. Note that this morning's reporters (BMO, BNS, M, SIG, AEO, DCI, FIVE) don't show in Nasdaq's surprise table yet, so the sweep can't speak for same-day reporters.

## What
- When Nasdaq's newest report names the **same fiscal quarter** as a future/today feed row (or a sheet's `next`), dated 0–3 days earlier, it's the same report: drop the projected `next` (the sheet then projects the following quarter or says so), and move the calendar row onto Nasdaq's `dateReported` with its figures (the 0119 `reportDayRow` path), on every range shape the client sends.
- Range-proof fallback: a date override from the 8-K (`data/dateOverrides` + `data/settled-sessions.json` with accession `0001628280-26-076473`, acceptance time from EDGAR) for CRDO Dec 1, so the fix doesn't depend on Nasdaq's lag.
- The unfurl (`tickerShareTitle`) follows the same rule.

## Acceptance criteria
- [ ] Live: `/api/calendar?from=2026-12-01&to=2026-12-01` lists CRDO on **Dec 1** with `eA` (1.36 on the company basis, or Nasdaq's pair marked "basis differs") and `rA` ≈ 540.2M. No CRDO row on Dec 2 in any of 6 fresh range shapes (one-day, week chunk, two weeks), logging `cf-ray` colos.
- [ ] Live: `/api/ticker/CRDO` `next.date` is not `2026-12-02`, and no `next` shares `history[0]`'s quarter. The Read doesn't say "reports … Dec 2", and `og:title` for `/t/CRDO` doesn't say "reports Wed, Dec 2".
- [ ] A unit test for `alreadyReported` (or its replacement): `next` 1 day after `reported[0]` with a matching quarter → true; `next` 1 day after with a **different** quarter → false (a late filer catching up keeps its real next report); the existing 4–29-day cases are unchanged.
- [ ] A worker test reproduces CRDO from the feed's projected Dec 2 row plus Nasdaq's Dec 1 surprise row, on the week chunk, a one-day read and a range that holds only Dec 2.
- [ ] 390×844 and 1440×900: the CRDO sheet shows the Dec 1 report as the latest result, not "today".

## Test plan
`tests/unit/pending.test.ts` same-quarter cases; a worker test in the style of 0123's ZS/CRWD tests; e2e unchanged.

## Out of scope
Whether Nasdaq's $0.86 is the right actual (it's neither GAAP $0.80 nor non-GAAP $1.36). That's 0058/0136's basis question.

## Shipped
- `alreadyReported` (`shared/pending.ts`) takes Nasdaq's newest `fiscalQtrEnd`: a figureless feed row 1–3 days after Nasdaq's newest report is that report when the quarter ended at most 95 days before the row (`standsFor`, pastRows' period rule). No quarter known, or another quarter (a late filer catching up), keeps the row as before. The sheet's `next`, the Read and the unfurl follow.
- Range-proof data: `data/date-overrides.json` CRDO Dec 1 (8-K ex. 99.1, call 2:00 p.m. PT settles after the close, `basis: "differs"`) and `data/settled-sessions.json` CRDO Dec 1 amc (accession 0001628280-26-076473, accepted 2026-12-01T21:11:31Z).
- Calendar without a company date: the past check (0072/0076) already moves the row onto Nasdaq's day two trading days after it; the same-day move for a today row is not built (every today row would cost a history read against the 50-subrequest budget). See LESSONS 2026-12-02.
- Tests: `tests/unit/sameQuarter0138.test.ts`.

## Re-review 2026-12-03 07:00 UTC (critic) · bounce 1 of 2
The date part passes live (build `7b12f1d9`, ORD): CRDO is on **Dec 1** with `eA` 0.86 and `ob: 1` on 6 range shapes (one-day Dec 1, week chunk, two weeks, Dec 1–4, Nov 29–Dec 2), and there's no Dec 2 row on any of them. `/api/ticker/CRDO` `next` is Mar 2, and `og:title` reads "CRDO earnings expected around Tue, Mar 2 (not yet confirmed)". **Still failing: `rA` is `null` on all 6 reads**, and the first criterion asks for `rA` ≈ 540.2M (8-K ex. 99.1: revenue $540.2M). The calendar shows an EPS figure with no revenue for a report that's two days old. Lowered to P1 because the date is right now.
**Bar:** `rA` ≈ 540.2M on Dec 1 on the same 6 range shapes (or the 8-K revenue carried with the override, since the feed's row was the phantom one).
