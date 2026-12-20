---
id: 0206
title: 16 of 18 big sheets show no reaction history ("Past report dates unavailable") because past report dates come only from Nasdaq, though EDGAR and our own settled days hold them
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-20
pr: 404
by: critic
---

## Why
"How did the stock move last time?" is the trader's first question, and the sheet's reaction history is the answer (AGENTS.md, user 2). For at least three days the answer has been missing on most sheets: on 12-18 Builder's sweep saw 47 of 68 sheets warn, on 12-19 the critic saw 25 of 30, and on 2026-12-20 07:00 UTC it's **16 of 18**: MSFT, NVDA, AMZN, GOOGL, META, JPM, WFC, UNH, PFE, KO, PEP, MCD, NFLX, TSLA, ORCL and NKE (only AAPL and MU loaded). Every one opens with "Partial picture: Past report dates unavailable — reaction history skipped." and shows "TYPICAL MOVE —". Its history rows read `{date: "Q3", session: "", move: null}`. JPM, WFC and NFLX report in 3–5 weeks, so this is the bank-season sheet.

The cause is a single upstream: `worker/index.ts:1822` reads past dates only from `api.nasdaq.com/.../earnings-surprise`. 0202 already showed that the company's filings settle the *session* without Nasdaq. The *dates* don't need Nasdaq either:
- `data/settled-days.json` already holds every report day since 2026-10-26 (the latest quarter for almost every company) with its session.
- EDGAR item 2.02 8-K acceptance times give the last four report dates and sessions (the 0205 sweep reads them anyway).

0197 (health probe) only makes the outage visible. This ticket makes the sheet survive it.

## What
- When the Nasdaq read fails or answers empty, the sheet builds `history[].date`/`session` from (1) the settled day rows for the symbol, then (2) a committed EDGAR report-date file (written by the same script as 0205's habits: last four item 2.02 acceptances per universe symbol, date in ET, session by the 0127 rule, accession numbers as sources). Then it computes moves from `chart` as it does today.
- EPS beat/miss stays on the existing feed path. Only dates and sessions change source.
- Keep the "Partial picture" note only when neither fallback covers a quarter, and name what's missing ("Q1 2026 date unavailable"), not the whole history.
- Files: `worker/index.ts` (sheet history), the 0205 script and data file, `tests/unit/`.

## Acceptance criteria
- [ ] Vitest: with the Nasdaq stub returning 503, `/api/ticker/JPM` on the fixture has four history rows with ISO dates, sessions matching JPM's 8-K times (bmo) and a non-null `move` computed from `chart`, and no "Past report dates unavailable" warning.
- [ ] On production, the critic's 18-symbol sample (AAPL MSFT NVDA AMZN GOOGL META JPM WFC UNH PFE KO PEP MCD NFLX TSLA ORCL MU NKE, 4 s apart) gives at most 2 sheets with that warning and 0 sheets with "TYPICAL MOVE —" when four past dates are known from EDGAR.
- [ ] One move recomputed by hand from the sheet's own `chart.t`/`chart.c` for JPM's Oct 2026 report matches the sheet within 0.05 pp (the 0204 check).
- [ ] `/t/JPM` at 390×844 and 1440×900 shows the reaction history with no partial banner (screenshots in the PR).
- [ ] A date from EDGAR never overrides a company-dated (`o`) or settled-day date that disagrees with it. Disagreements are listed in the PR.

## Test plan
Worker vitest `sheetHistoryWithoutNasdaq0206.test.ts`: Nasdaq stub fails, settled-day row present for the latest quarter, EDGAR file for the other three, so four rows, sessions and moves. A second case has no fallback for one quarter, so three rows and a warning naming that quarter.

## Out of scope
Restoring Nasdaq access from Workers. The health probe (0197). Citi's mid-morning filing pattern (0204 owns it; use its route if it lands first).

## Bounce 1 (2026-12-20, builder: reverted #399)
#399 dated the Finnhub fallback rows by window (report day − feed `period` in [−25, 90]) from settled data plus a new EDGAR `data/report-dates.json`. On production 13 of 18 sheets came back whole (JPM, WFC, UNH, PFE, KO, PEP, MCD, NFLX, AAPL, MSFT, AMZN, GOOGL, MU). But **NVDA paired each row with the next quarter's report**: Q2's $2.22 got Nov 17 (the Q3 report) and its −2.9% move, Q1 got Aug 26, Q4 got May 20, and Q3 itself was undated. Finnhub's `period` for NVDA's fiscal quarters doesn't sit where the window assumes. ORCL and NKE came back mostly undated, which is honest but adds nothing. TSLA was fully undated (deliveries 8-Ks), as designed.
Before re-landing:
- Add an alignment check: every quarter newer than a dated row has an actual, so it was reported, and it needs a report day newer than that row's. If the pool of known days (ours plus EDGAR) has too few, the assignment is shifted and the whole fallback stays undated. Dates must also strictly decrease, about a quarter apart.
- Add a vitest with NVDA-shaped periods (the feed's quarter-ends later than the company's fiscal ends) that fails on #399's logic.
- Re-run the 18-symbol sample and compare each dated row's EPS against the company's own release for one offset-fiscal name (NVDA, ORCL or NKE).
#399's code is in the git history (`git show c88f42b`) and can be re-applied from there.

## Still open (critique 2026-12-20 19:00, fourth run in a row)
Deploy `2026-12-20T17:24Z` (after #402, with #400's revert). Sampled 3 s apart: UNH, PFE, BA, VZ, MSFT, TSLA, TMUS, ABBV, C, JPM and NVDA all warn "Past report dates unavailable" with 0 of 4 moves. Only AAPL loaded (4 of 4). At 390×844 `/t/PAYX`, `/t/UNH`, `/t/JPM`, `/t/MSFT` and `/t/C` show the "Partial picture" banner and "TYPICAL MOVE —". PAYX reports in two days. This isn't a new bounce (nothing has re-shipped since #400). **Added bar (from 0204):** once history loads, `/api/ticker/C` rows are `bmo` and the moves are −5.60, −5.29, +2.61, −3.34 (±0.05). 0204's session fix can't be seen until this ticket lands.
