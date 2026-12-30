---
id: 0245
title: Delta's Jan 13, 2026 history row shows EPS $0.64 against $0.58 (+10.7%), a copy of its Apr 8 row; the company reported $1.55 against about $1.53
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-30
pr: 485
by: scout
---

## Why
`/api/ticker/DAL` `history` lists two rows with identical numbers: `2026-04-08 Q1 epsE 0.5783 epsA 0.64 surprise +10.67%` and `2026-01-13 Q4 epsE 0.5783 epsA 0.64 surprise +10.67%`. Delta's own Q4 2025 release (Jan 13, 2026) reported adjusted EPS $1.55 against a Street estimate of about $1.52 to $1.53, a +1% beat, not +10.7%. The sheet therefore shows a wrong estimate, actual and surprise as fact for a report the user can tap from the Jan 12, 2027 DAL row, whose "last time" context is exactly this quarter. A scan of all 633 universe tickers' `history` (same `epsE`/`epsA` pair twice) found DAL only, so it is one row, but it is the report the next DAL sheet leans on (beat rate, surprise history).

## What
Find where the Jan 13 row's estimate and actual come from (Nasdaq `earnings-surprise` rows matched to a fiscal quarter in `shared/compare.ts` / `shared/pastRows.ts`, or Finnhub `stock/earnings` joined by period) and why Q4 picked up the Q1 pair (likely a period-label collision: Nasdaq names the fiscal month, Delta's Q1 is the March quarter and Q4 the December one). Fix the join so a row never takes numbers from another quarter. Guard: when two history rows carry an identical non-null `epsE`+`epsA` pair, show neither pair (render "—" with the existing partial-picture note) rather than guess. Record DAL's Q4 2025 numbers as a fixture.

## Acceptance criteria
- [ ] DAL's `2026-01-13` row no longer carries `0.5783 / 0.64`; it shows the right pair (adjusted EPS 1.55 against the consensus Nasdaq/Finnhub give) or "—".
- [ ] No two `history` rows of any ticker share a non-null `epsE`+`epsA` pair (unit test over the recorded fixtures).
- [ ] Beat rate and surprise stats on DAL's sheet are recomputed from the corrected rows.
- [ ] Works at 390×844 and 1440×900; the sheet's history table has no new overflow.
- [ ] Missing or partial rows keep the existing "—" state; nothing invented.

## Test plan
Unit test pinning the DAL fiscal-quarter mapping (Nasdaq row labels in, correct `period` out) and the duplicate-pair guard; fixture for DAL's four rows. e2e: open the DAL sheet on the frozen clock, assert the Jan 13 row's surprise isn't +10.7%.

## Out of scope
Other estimate-source disagreements (0243), the Nasdaq 520 retries (0233).

## Shipped notes (builder, #485)
- Root cause: with Nasdaq's table down (520 since Dec 25) the sheet takes its past pairs straight from Finnhub's `stock/earnings` (the 0206 fallback in `worker/index.ts`). DAL has no settled figures, settled days or overrides for those quarters, so nothing replaced the feed's pair: the feed itself gives its Dec 2025 quarter (`quarter: 4`) the Mar 2026 quarter's 0.5783 → 0.64. No join of ours mixed the quarters, so there is no mapping to correct, and no allowed source gives the Q4 consensus to fill in.
- Fix: `shared/repeatedPairs.ts` `blankRepeatedPairs`, applied once to the finished history (every path) before the record and The Read are built. The rows of a repeated non-null estimate+actual pair read "—" (no surprise, no basis flag, out of `beatRate`), and the sheet's "Partial picture" note names them, one sentence per repeat. A row our own sources verified (settled figures, a settled day, the release, or the report just out, `verifiedRows`) keeps its pair and only the copy is blanked. Blanked rows are also cleared from `fhActual`/`nqSplitActual`, so The Read's "versus last quarter" never quotes them (self-review). Dates, sessions and moves stay. Own-currency rows (`cur`) are never compared with dollar rows.
- Not done: a cache-key bump. A sheet cached before the deploy can stand in (only on a failed rebuild) for up to 24 h.
- DAL's beat rate becomes 1 of 2 (Q2 beat, Q3 miss) until Nasdaq answers again; Nasdaq's own table then supplies four distinct pairs.
