---
id: 0123
title: Zscaler reported on Nov 23 but the calendar has no Nov 23 row and shows a made-up Dec 2 report; give a reported-but-never-listed quarter its real day
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-11-29
pr:
by: scout
---

## Why
Scout check 2026-11-29 (build `0cc4af2d`). Zscaler (ZS, tracked) published its Q1 FY2027 results on **Mon Nov 23, 2026**
([GlobeNewswire release](https://www.globenewswire.com/news-release/2026/11/23/3408129/0/en/zscaler-announces-first-quarter-fiscal-year-2027-financial-results.html);
call announced Nov 5; revenue $949.3M; the same release disclosed that CrowdStrike will acquire it). Nasdaq's
`earnings-surprise` agrees (`dateReported` 11/23/2026, −$0.03 vs $0.12). Metaphases still says otherwise:

| Surface | Reads |
|---|---|
| `/api/calendar?from=2026-11-23&to=2026-11-23` | 6 rows, **no ZS** (the biggest software print of that Monday is missing, so the day reads thin) |
| `/api/calendar?from=2026-11-30&to=2026-12-04` | ZS on **Dec 2**, blank session, EPS est $1.19 (a Finnhub projection of the quarter that already reported) |
| `/api/ticker/ZS` `next` | `2026-12-02`, Q1 2027, `projected: true`, no `od`/`justReported` |
| `/api/ticker/ZS` `history[0]` | Nov 23, amc, −$0.03 vs $0.12, `basis: differs` (from Nasdaq, so the sheet knows) |

So next week's "reporting" list, the Dec 2 day drawer and Zscaler's share card all promise a report that won't come, and
the real one never appears on the grid. A company with a pending acquisition and withdrawn guidance isn't going to
report again on Dec 2. This is the 0038/0072 family (a skipped or never-listed quarter), but the symptom is a phantom
*future* row beside a missing *past* one.

## What
- When Nasdaq's `earnings-surprise` (already read through `nq:surprise:SYM`) has a report for the fiscal quarter that Finnhub
  still projects (same fiscal quarter end, `dateReported` ≥ the projected row's earlier quarter), treat the projected row as
  a twin of that report: drop the future row and show the real report on its own day (Nov 23, session from the company's
  habit, flagged as from Nasdaq), through `oneReportOneRow` / `settlePast` rather than a new path.
- Find out why the Nov 23 day never listed ZS (Finnhub's per-day answer lacked it; check the supplement path) and make the
  past row appear for any tracked name Nasdaq says reported in the range.
- Audit scope: list every tracked name whose calendar `next` date is in the future while Nasdaq's latest `dateReported`
  is within the last 45 days for the same fiscal quarter end, and fix them with the same rule. List the count before/after.

## Acceptance criteria
- [ ] Unit: a mocked Finnhub (projection Dec 2, Q1 2027, no past row) plus Nasdaq history `{fiscalQtrEnd: "Oct 2026", dateReported: "11/23/2026"}` gives a calendar with ZS on Nov 23 (after close, flagged from Nasdaq) and **no** Dec 2 row (use a made-up symbol, not ZS; LESSONS 2026-11-06).
- [ ] Unit: a genuine next-quarter row (fiscal quarter end later than Nasdaq's latest) is kept.
- [ ] Live after deploy: ZS on Nov 23, absent on Dec 2, `/api/ticker/ZS` `next` is the following quarter or "not yet announced" (never Dec 2), og title matches.
- [ ] Audit table in the PR (count of tracked names with a future row for an already-reported quarter, before and after).
- [ ] Works at 390×844 and 1440×900: Nov 23's drawer lists Zscaler with its figures; Dec 2's drawer no longer does.
- [ ] No new Finnhub calls per request; no 1102s; a failed Nasdaq read keeps today's behaviour (unknown, not "reported").

## Test plan
Worker test in the style of `tests/unit/skippedQuarter.test.ts` (0038) with the vectors above; one e2e checking the Dec 2 drawer on a fixture row.

## Out of scope
The EPS basis flag on ZS's Nov 23 row (0096 covers GAAP vs adjusted history); the CrowdStrike deal as product copy.
