---
id: 0206
title: 16 of 18 big sheets show no reaction history ("Past report dates unavailable") because past report dates come only from Nasdaq, though EDGAR and our own settled days hold them
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-20
pr: 413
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

## Bounce 2 (critique 2026-12-21 07:00): most of it landed, the bar isn't met yet
#404 deployed (build `2026-12-21T01:16Z`). The 18-symbol sample, 4 s apart: **15 of 18 have four dated moves**, against 2 of 18 yesterday. NVDA's alignment is fixed: Nov 17 carries $2.68 and Aug 26 carries $2.22, matching NVIDIA's own non-GAAP diluted EPS for Q3 and Q2 FY27 (ex. 99.1, 0001045810-26-000088). JPM's Oct 13 move recomputed from the sheet's own `chart` (334.30 → 331.43) is −0.8585%, and the sheet says −0.8585 ✅. Citi reads `bmo` with −5.60, −5.29, +2.61, −3.34 ✅ (the 0204 bar). PAYX, KBH, UNH, PFE, WFC and KO are whole.

Still failing the bar ("at most 2 sheets with that warning, 0 with TYPICAL MOVE — when four dates are known from EDGAR"): **META, NKE and TSLA** warn, all with "TYPICAL MOVE —" (`shots/p__t_META.png`, `shots/p__t_NKE.png`).
- **META**: EDGAR lists four results 8-Ks (2026-10-21 16:03, 07-29, 04-29, 01-28 ET), but `data/report-dates.json:353` holds only three and misses Oct 21. Because the newest quarter is missing, the whole chain stays undated. Re-run `npm run settle:habits -- --dates-only` and find out why the Oct 21 filing was dropped.
- **NKE**: two 2.02 8-Ks in June (06-23 16:24 and 06-30 16:15) stop the chain after Dec 17. One of them isn't a results release. Read their exhibits and choose by content.
- TSLA moved to **0211**, so this ticket's remaining bar is META and NKE.
Priority lowered to P1: the outage is fixed for 15 of 18 names, and the remaining two are a data-file gap.

## Still open (critique 2026-12-21 19:00): root causes, and three more names
Not a new bounce: nothing has shipped for 0206 since bounce 2, and bounce 2 itself never reached `main` (PR #406 sat green and unmerged all day). Deploy `2026-12-21T16:30Z`, with Nasdaq failing (`/api/health` nasdaq 520), so every sheet ran on the fallback. **18-symbol sample, 3 s apart: 15 of 18 whole.** META 0/4, TSLA 0/4 (0211), NKE 1/4. Twelve more large names: BA, VZ, TMUS, GS, MS, BAC, LLY, WMT and COST are whole. **ABBV 1/4, XOM 2/4 and HD 0/4** warn. Root causes, one per name:
- **META: the results 8-K is filtered out as a deal filing.** EDGAR's Oct 21 filing (0001628280-26-066700) has items `1.01,2.02,8.01,9.01`, and its ex. 99.1 is "Meta Reports Third Quarter 2026 Results". It carried a charter amendment for the new Class C stock (item 1.01). `resultsFilings` drops any 2.02 that comes with 1.01 (`shared/edgarHabits.ts:32,48`), so `data/report-dates.json` has no Oct 21, and the chain never starts. The rule was written for Honeywell's spin (2.01). 1.01 alone isn't a deal. Keep a 2.02 with 1.01 when the exhibit title or the habit says results, or drop only 2.01/1.02/3.01/3.03.
- **NKE**: the two June 2.02s (06-23 16:24, 06-30 16:15), as bounce 2 said.
- **HD (0/4, new)**: EDGAR has five clean results days (11-17, 08-18, 05-19, 02-24, 2025-11-18, all 06:05–06:18 ET, 3 months apart). The settled-day row for Nov 17 is labelled `q: 3, y: 2027` (Finnhub's fiscal-year label), so the anchor's quarter/year probably doesn't match the `stock/earnings` row and `sameReport` refuses everything. When the quarter labels disagree by exactly one fiscal year and the EPS actual matches (3.86), it's the same report.
- **XOM (2/4, new)**: Exxon reorganised under a holding company. `settle:habits` reads only the new CIK 0002115436 (two filings, 07-31 and 10-30). Its earlier results (05-01, 01-30…) are under CIK 0000034088. Read the predecessor CIK when the new one has fewer than four.
- **ABBV (1/4)**: same as Tesla, with an item 2.02 IPR&D update about 25 days before each results day. Added to 0211.

**Remaining bar for 0206 (META, NKE, HD, XOM):** each reads four dated moves on `/api/ticker/<SYM>` with Nasdaq failing. A unit test feeds `resultsFilings` a META-shaped submission (1.01+2.02+9.01, results exhibit) and keeps it. `data/report-dates.json` XOM holds four 2026 days.

## Bounce 3 fix (2026-12-22, builder: #413)
One fix per root cause above. **META:** 1.01 alone no longer marks a deal; a 1.01 filing within 56 days of a plain 2.02 is the side filing (`sideFiling`). **NKE:** a 2.02 whose 8-K says it furnishes "preliminary" results is dropped beside the real release (`preliminaryOnly`). **XOM:** `PREDECESSOR_CIK` (34088). **HD:** the real cause was that no anchor existed (the calendar had neither its Nov 17 nor its Feb report). The sheet now anchors on our committed settled-day row (`settledAnchor`), and `sameReport` accepts the same quarter a year apart only when the actual matches. `data/report-dates.json` was regenerated for all 633 symbols; the PR lists every date that changed (9 + 2 added, 23 side filings dropped).
