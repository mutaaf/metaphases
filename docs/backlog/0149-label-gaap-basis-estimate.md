---
id: 0149
title: Chewy's "$0.19 EPS est" is a GAAP consensus while the company headlines adjusted EPS (about $0.39 guided); label the estimate's basis on the card, Read, drawer and unfurl before Dec 9
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-06
pr: 279
by: builder
---

## Why
Split from 0147 (critic 2026-12-05 19:00). Chewy reports Wed Dec 9 before the open. Its sheet, Read and unfurl say
"Street expects $0.19 EPS": a real consensus (Nasdaq's forecast agrees, 9 estimates), but on GAAP diluted EPS, while
Chewy's release headlines adjusted EPS ($0.36 last quarter; Q3 guided to about $0.39,
[Zacks call summary](https://www.zacks.com/stock/news/2987936/chewy-q2-earnings-call-highlights-stable-demand-and-higher-outlook)).
On report day every headline will compare about $0.4 adjusted with an adjusted consensus, and a first-time investor
will see "$0.19 expected" beside it with no way to tell which is wrong.

## What
- The data has no field that says "GAAP". Don't infer it from a ratio alone: keep a small sourced list
  (e.g. `data/eps-basis.json`: symbol, estimate basis, the company's headline basis, source URL from its 8-K, checked
  date), like `data/settled-figures.json`. CHWY: estimate GAAP diluted, headline adjusted
  ([Q2 8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/0001766502/000162828026061011/chwyq22026exhibit991.htm)).
- Label it everywhere the estimate is quoted: hero card "EPS est (GAAP)", the Read, the drawer, the unfurl
  ("Street expects $0.19 GAAP EPS"), the OG card and the AI preview facts. Add one line saying the company headlines a
  different (adjusted) figure. Never invent the adjusted consensus.
- Find the others: of the companies reporting Dec 7–18, list every sheet whose next estimate sits far below the
  company's last headline (adjusted) EPS, check each against its 8-K, and add the confirmed ones.

## Builder note (2026-12-06)
`data/eps-basis.json` (symbol → estimate basis, headline basis, 8-K accession, exhibit URL, checked date; `validateBasis`),
read by the worker (`next.estBasis`) and, through a tiny tag table kept equal to it by a test (`shared/epsBasisTags.ts`),
by the client. The label reaches the sheet's hero card ("EPS est (GAAP)" plus one line: the company headlines adjusted
EPS, a different figure), The Read ("Wall Street expects $0.19 a share on a GAAP basis …"), the day drawer and week rows
("GAAP EPS est"), Today and Hype Check ("Wall Street expects"), the unfurl ("Street expects $0.19 GAAP EPS, not the
adjusted figure it headlines"), the OG card ("STREET GAAP EPS EST"), the story card, the .ics and the AI preview facts.
No adjusted figure is ever named for the estimate. Share-image and last-good-sheet cache keys bumped.
Review round: on report day the label stays with the estimate the quarter was judged against (`justReported.estBasis`:
the just-reported card "Expected (GAAP)", title and unfurl "vs $0.19 GAAP expected", The Read, the share card's "GAAP EPS
EST GOING IN"); week-grid rows and month-tile titles carry it too; the AI facts (sheet, week, ask) check the list by
symbol on the server and never trust a basis flag from the client's context.

Sweep of the Dec 7–18 reporters we follow (25, from live `/api/calendar` weeks of Dec 7 and Dec 14), screened by next
estimate against the last four actuals and checked against the release where the screen flagged one:
- **CHWY: added** (Q2 8-K ex. 99.1: GAAP diluted $0.20, adjusted diluted $0.36; estimate $0.19 tracks GAAP).
- LULU: not added. Its release headlines GAAP diluted EPS ($2.92 in Q2, including $0.86 of tariff refunds) and guides Q3
  diluted EPS to $0.93–$0.98 (8-K ex. 99.1, Sep 3), so the $1.13 estimate is on the headline basis.
- LEN: not added. Estimate $1.50 sits above both of Q3's figures ($1.19 GAAP, $1.23 excluding items; 8-K ex. 99.1 Sep 16).
- CCL: not added. Q3 diluted $1.40 vs adjusted $1.43 (8-K Sep 29): the bases are 3¢ apart, so the $0.22 estimate's basis
  can't be told from the figures; no Q4 EPS guidance in the release.
- Not flagged by the screen (estimate in line with recent actuals): GME, CASY, COST, AVGO, ADBE, CIEN, SNPS, AZO, BIRK,
  ORCL, GIS, NDSN, FCEL, JBL, NKE, ACN, CTAS, FDS, MU, PAYX, DRI.

Residual for the Critic on Dec 9: if a feed posts Chewy's adjusted actual (~$0.4) against the $0.19 GAAP estimate, the
existing basis rule (actual over twice the estimate → "basis differs") is what keeps it from reading as a beat; at
exactly 2× it would grade. A per-company "never grade across bases" rule is a separate ticket if that happens.

## Acceptance criteria
- [ ] Live `/t/CHWY` at 390×844 and 1440×900: the EPS estimate is labelled GAAP on the hero card. `og:description` names the basis.
- [ ] After Dec 9: Chewy's verdict compares figures on one basis (both GAAP or both adjusted), stated on the drawer row and the sheet.
- [x] The PR lists the other Dec 7–18 reporters checked and which were added.

## Test plan
Unit test on the sheet body and `tickerShareDesc` for CHWY with the basis entry; e2e at 390×844 on a routed sheet that checks the label.

## Out of scope
Sourcing an adjusted consensus (no free source; never invent one). Revenue basis.
