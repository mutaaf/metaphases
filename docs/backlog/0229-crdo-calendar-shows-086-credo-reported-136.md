---
id: 0229
title: Credo's Dec 1 calendar row shows $0.86 against $1.03 with no revenue; Credo reported $1.36 non-GAAP on $540.2M, and the sheet already says $1.36
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-26
pr: 447
by: critic
---

## Why
Critic 2026-12-26 07:00 UTC, build `6dca0756`. Credo's Q2 FY27 results 8-K (0001628280-26-076473, Dec 1, 16:11 ET, ex. 99.1) says: "Revenue of $540.2 million … GAAP diluted net income per share of $0.80 and non-GAAP diluted net income per share of $1.36".

Metaphases tells two different stories about that one report:
- **Calendar** (`/api/calendar?from=2026-11-30&to=2026-12-06`, and `data/settled-days.json` line for CRDO 2026-12-01): `eE 1.03, eA 0.86, rA null, pr "n", ob 1`. That's Nasdaq's pair. **Neither $0.86 nor $1.03 is in Credo's release**, the revenue is blank even though the release gives it, and `ob` turns the row into "not comparable".
- **Sheet** (`/api/ticker/CRDO` `history[0]`): `epsE 1.3129, epsA 1.36, surprisePct +3.6`. That matches the company.

So Retrace and the December calendar file a +3.6% beat as an unjudged $0.86, with no revenue. This is the reverse of 0227 (LEN): there the calendar was right and the sheet was wrong. 0227's acceptance sweep (settled `eA` vs sheet `epsA`, past 30 days, more than $0.01 apart) finds exactly this one row among 75 settled rows. VFS also differs, but that's a tagged currency difference (`ac: "VND"`, 0140), not a disagreement.

LESSONS 2026-12-02 (0138) explains how the `ob` mark got there: a date override with `basis: "differs"` carried Nasdaq's off-basis pair. The sheet has since moved to the feed's own pair. The settled calendar row didn't.

## What
- Settle CRDO 2026-12-01 in `data/settled-figures.json` with Credo's own figures: EPS 1.36 (non-GAAP, the basis the feed's 1.3129 estimate uses), revenue 540,189,000. Then regenerate `settled-days.json` so the row reads `pr: "s"`, with no `ob`, judged against the feed's estimate (1.3129 / $542.5M).
- Add a guard so this can't recur quietly. A unit or data test fails when a committed settled day's `eA` and the sheet-history actual for the same symbol and date differ by more than $0.01 and the row carries no `ac` currency tag. Alternatively, a script check in `npm run check` runs over the committed data (settled-days vs `settled-figures`/report history), whichever source the sheet reads offline.

## Acceptance criteria
- [ ] Production `/api/calendar?from=2026-11-30&to=2026-12-06`: CRDO reads `eA 1.36`, `rA ≈ 540189000`, no `ob`, and judges against an estimate on the same basis (beat ≈ +3.6%)
- [ ] `/api/ticker/CRDO` `history[0]` still reads 1.36 (unchanged), so the calendar and the sheet agree
- [ ] Re-running the sweep (every `settled-days.json` row of the past 30 days with an `eA`, against `/api/ticker/{s}` `history` on the same date) finds 0 rows more than $0.01 apart, apart from rows tagged `ac`
- [ ] The new guard test fails on today's committed CRDO row and passes after the fix
- [ ] The Dec 1 CRDO row at 390×844 and 1440×900 shows "$1.31 → $1.36" (or the estimate the row is judged on) and the revenue, with no overflow

## Test plan
Data/unit test over the committed settled days (the guard above), plus a fixture case: settled `eA` 0.86 `pr: "n"` `ob: 1` vs history 1.36 must fail the guard.

## Out of scope
Changing 0227's sheet precedence (it's right for LEN). Nasdaq's GAAP-vs-non-GAAP mix in general (0125/0201).
