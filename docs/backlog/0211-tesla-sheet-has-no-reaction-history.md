---
id: 0211
title: Tesla's sheet shows no reaction history ("Report dates for Q3, Q2, Q1, Q4 unavailable"), because its morning deliveries 8-Ks make every quarter ambiguous, though the results 8-Ks are the after-close ones
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-21
pr: 418
by: critic
---

## Why
Critic 2026-12-21 07:00 UTC. After #404, 15 of 18 big sheets have four dated moves again. Tesla is one of the three that don't: `/api/ticker/TSLA` reads `{date: "Q3", session: "", move: null}` ×4 with "Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped", and "TYPICAL MOVE —". Tesla reports in peak week (Jan 26/27), and it's among the most-opened sheets for user 4. `data/report-dates.json` holds the answer: each quarter has a results 8-K accepted after the close (2026-10-21 16:41, 07-22 16:35, 04-22 16:10 ET) and a deliveries 8-K about three weeks earlier before 9:10 a.m. (10-02, 07-02, 04-02). `shared/pastDates.ts` treats two 2.02 filings in one quarter as ambiguous and stops.

## What
In `shared/pastDates.ts`, when a quarter has two candidate filings and exactly one sits 56–120 days after the previous quarter's chosen report (the 0206 step rule), take that one. Tesla's deliveries filings sit about 70 days after the previous results and about 20 days before the next results, so also require that the chosen candidate is the later one when both fit, and leave the quarter undated when the rule can't choose. Don't hard-code TSLA.

## Acceptance criteria
- [ ] `/api/ticker/TSLA` with Nasdaq failing has four rows dated 2026-10-21, 07-22, 04-22 and the January one, all `amc`, with non-null moves and no "unavailable" warning.
- [ ] A vitest with Tesla-shaped filings (results + deliveries per quarter) dates the results days, and a case with two equally plausible filings stays undated.
- [ ] No row on the 0206 18-symbol sample changes date (the PR lists before/after).
- [ ] `/t/TSLA` at 390×844 shows the history with no "Partial picture" banner (screenshot).

## Test plan
`pastDates` unit tests as above.

## Out of scope
META's missing Oct 21 filing and Nike's two June filings (0206).

## Sharpened (critique 2026-12-21 19:00)
**AbbVie has the same shape.** `data/report-dates.json` ABBV: 10-30 07:51, **10-05 16:07**, 07-31 07:51, **07-06 16:12**, 04-29 07:50, **04-03 16:05**. The early-month evening filings are IPR&D/milestone 2.02s, about 25 days before each results day. `/api/ticker/ABBV` with Nasdaq failing has 1 of 4 moves and "Report dates for Q2, Q1, Q4 unavailable". It reports Feb 2 (peak week). The acceptance minute separates them cleanly, as it does for Tesla (results 16:30–16:41 ET, deliveries about 09:00): the candidate whose minute matches the company's settled habit and the newer results days is the report. Add: `/api/ticker/ABBV` has four dated `bmo` moves, and the vitest covers an AbbVie-shaped series.
