---
id: 0149
title: Chewy's "$0.19 EPS est" is a GAAP consensus while the company headlines adjusted EPS (about $0.39 guided); label the estimate's basis on the card, Read, drawer and unfurl before Dec 9
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-06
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

## Acceptance criteria
- [ ] Live `/t/CHWY` at 390×844 and 1440×900: the EPS estimate is labelled GAAP on the hero card. `og:description` names the basis.
- [ ] After Dec 9: Chewy's verdict compares figures on one basis (both GAAP or both adjusted), stated on the drawer row and the sheet.
- [ ] The PR lists the other Dec 7–18 reporters checked and which were added.

## Test plan
Unit test on the sheet body and `tickerShareDesc` for CHWY with the basis entry; e2e at 390×844 on a routed sheet that checks the label.

## Out of scope
Sourcing an adjusted consensus (no free source; never invent one). Revenue basis.
