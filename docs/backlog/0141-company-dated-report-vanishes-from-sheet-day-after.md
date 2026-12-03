---
id: 0141
title: The morning after a company-dated report, the sheet forgets it happened (Macy's −15% on its report reads "what to watch in this report"; CRM's beat unfurls as "expected around Feb 23")
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-03
pr:
by: critic
---

## Evidence 2026-12-03 07:00 UTC (critic, build `7b12f1d9`, colo ORD)
On the day after Dec 2's reports, `/api/ticker/{S}` splits cleanly on whether the calendar row carries a company date (`o`):

| Ticker | Dec 2 row | `justReported` | `history[0]` | `next` | Sheet / unfurl says |
|---|---|---|---|---|---|
| DCI, SIG, AEO, AI, NTSK | no `o` | ✅ Dec 2 | Dec 2 | — | "Just reported" |
| **CRM** | `o` | ❌ none | Dec 2 (4.14) | Feb 23 | Card: "NEXT REPORT · Around Tuesday, February 23". `og:title` "CRM earnings expected around Tue, Feb 23 (not yet confirmed)" |
| **SNOW**, **FIVE** | `o` | ❌ none | Dec 2 | Feb 23 / none | same pattern |
| **M** (Macy's) | `o`, `eA` null | ❌ none | **Sep 10** | **none** | Read: "It has beaten the estimate in 4 of its last 4 reports… ±2.8% … the size of swing to be ready for". The card offers "What to watch in this report · Write the preview". `og:title` "Macy's, Inc. (M) earnings". The stock is **−15.38%** on the report (`shots/p_light__t_M.png`). |
| **BMO**, **BNS** | `o`, settled (0139) | ❌ none | **Aug 25** | Feb 23 / Feb 22 | No trace of Dec 2. The calendar drawer shows CA$3.74 MISS (0139) |

Macy's reported before the open on Dec 2 ([8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/794367/000162828026076604/m-20261202xexx991.htm), accepted 12:04 UTC): adjusted diluted EPS **−$0.06**, GAAP $0.06, net sales $4,700M plus other revenue $227M. Salesforce ([8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/1108524/000110852426000258/crm-q3fy27xexhibit991.htm), 21:06 UTC): non-GAAP diluted **$4.14**, revenue **$11.6B**. Both match the history row or calendar where present. What's wrong is the sheet's state, not the figures.

Likely cause (code reading): the day-after branch `} else if (skip && skipRow && !pending && !companyDated && !skipContested) {` (`worker/index.ts:1762`) never builds an `outcome` for a company-dated quarter. So there's no `justReported`, no `results-pending`, and 0139's `settledEps` (applied only `if (outcome)`, line 1771) never runs on the sheet. 0137 just gave most December mega-caps a company date, so this now hits most of the biggest reporters every morning. RY, TD, CM, KR, DG, ULTA, DOCU and PATH (all `o`) report today, Dec 3.

## Why
The day after a report is when most people open a sheet or share a link. A trader sees Macy's down 15% and a page inviting a *preview* of the report that caused it. A first-time investor gets an unfurl for Salesforce's 19% beat that talks only about February. The calendar and the sheet tell different stories about the same report.

## What
- In the sheet's outcome step, a company-dated quarter whose date has passed (within JUST_DAYS trading days) yields `reported` when the row or settled figures have an actual, and `results-pending` when none have landed. The company date stands; don't wait for the feed's `pending` two-day rule.
- `settledEps` applies on that path too, so BMO and BNS show their 6-K figures (closes 0139's sheet criteria).
- The unfurl (`tickerShareTitle`/`tickerShareDesc`) and the story card follow `justReported` as they already do for non-dated rows.

## Acceptance criteria
- [ ] Live, the morning after: for every company-dated reporter of the previous trading day (on Dec 4: RY, TD, CM, KR, DG, ULTA, DOCU, PATH; or the next such day), `/api/ticker/{S}` has `justReported.date` equal to the report day, or `next.status: "results-pending"` when no figure has landed. Script it over the whole day.
- [ ] Live: `/t/{S}` `og:title` for those tickers names the report just out, not "expected around <next quarter>".
- [ ] Live: BMO and BNS sheets (until Dec 7) show `justReported` with `epsA` 3.74 / 2.16 and the same verdict as the calendar drawer.
- [ ] Worker test: a company-dated row (override on Dec 2), `today` Dec 3, the feed's `symbol=` dropped the row. (a) Row with `eA` → `justReported`. (b) Row with no figures → `results-pending`, never `next: null` and never the following quarter alone. (c) A settled-figures entry → `justReported.epsA` equals the settled EPS. The non-dated DCI-shaped control is unchanged.
- [ ] 390×844 and 1440×900: the M-shaped sheet doesn't offer "What to watch in this report" for a report that's already out.

## Test plan
Worker test in the style of 0123/0138's (`tests/unit/sameQuarter0138.test.ts`), covering cases (a)–(c) above on a one-day and a week read. e2e fixture unchanged unless the recorded fixture has a company-dated past row.

## Out of scope
Macy's figures arriving late from the feed (the calendar honestly shows "figures pending"). Revenue basis for banks (0139 out of scope).
