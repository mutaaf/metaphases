---
id: 0147
title: Chewy's sheet calls its Sep 9 report a miss ($0.18 → $0.16) when the company made $0.20 GAAP and $0.36 adjusted, and quotes a $0.19 "Street" estimate without saying it's GAAP, four days before it reports
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-05
pr: 278
by: critic
---

## Why
Critic 2026-12-05 19:00 UTC (build `8987c56d`, deployed 17:11 UTC). Chewy reports **Wed Dec 9 before the open** (company notice, [finviz](https://finviz.com/news/424538/chewy-announces-fiscal-third-quarter-financial-results-conference-call), call 8:00 ET). Metaphases has the date and session right. The numbers around them are wrong or unlabelled:

| Metaphases (`/api/ticker/CHWY`, `/t/CHWY`) | Company ([Q2 8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/0001766502/000162828026061011/chwyq22026exhibit991.htm)) |
|---|---|
| History `2026-09-09` (period "Jul 2026"): **$0.18 → $0.16, surprise −11.1%**, a miss in the beat record | GAAP diluted EPS **$0.20**; adjusted diluted EPS **$0.36** (in line with the adjusted consensus, per Zacks) |
| History `2025-12-10`: $0.12 → $0.14 | Q3 FY25 GAAP diluted $0.14; adjusted $0.32 (the figure the press headlined) |
| Next: "Street expects **$0.19** EPS" (hero card, Read, unfurl) | Q3 adjusted EPS guided to **about $0.39** ([Zacks call summary](https://www.zacks.com/stock/news/2987936/chewy-q2-earnings-call-highlights-stable-demand-and-higher-outlook)) |

- The Sep 9 actual of **$0.16** matches neither of the company's figures. It comes from Nasdaq's `earnings-surprise` pair, so the beat record ("Beat 3 of its last 4") counts a quarter where the company beat on GAAP and met on adjusted as a miss.
- The Read already says "$0.19 … versus $0.20 last quarter on the same basis as that estimate", so the worker knows the estimate's basis is the GAAP series. But nothing on the card, the unfurl ("Street expects $0.19 EPS") or the drawer says GAAP. On Wednesday every headline will compare adjusted EPS (around $0.39) with an adjusted consensus. A first-time investor will see "$0.19 expected" next to "$0.4x reported" and won't know which number is wrong.
- Nasdaq's forecast endpoint also gives $0.19 for "Oct 2026" (9 estimates), so the estimate is a real GAAP consensus, not a typo. The defect is the unlabelled basis plus a history actual that is neither basis.

## What
- History join (`worker/index.ts`, `pickConsensus` / 0096's basis checks): when Nasdaq's actual for a quarter differs from Finnhub's actual for the same period by more than $0.02 **and** neither is within $0.02 of the other source's estimate basis, don't judge the row on Nasdaq's pair. Prefer Finnhub's same-period pair (here $0.20 against its own estimate), otherwise mark it "basis differs" (out of the beat record). Never call it a miss.
- When the upcoming estimate is on a GAAP basis (`stock/earnings` actuals track GAAP diluted EPS, as here), label it everywhere it's quoted: hero card "EPS est (GAAP)", the Read, the drawer and the unfurl ("Street expects $0.19 GAAP EPS"). Add one line saying the company headlines a different adjusted figure. Don't invent the adjusted consensus.
- Find the others: of the companies reporting Dec 7–18, list every sheet whose next estimate is GAAP-basis by the same test, in the PR.

## Builder note (2026-12-06)
Split in two, one concern per PR. This ticket ships the history half: when the two feeds' actuals for one quarter are
two figures (more than 2¢ and 5% apart, `feedActualsSplit`) and Nasdaq's pair reads as a miss, Finnhub's own pair
(the estimate's basis, 0058) stands in, or the row reads "basis differs" when Finnhub has no estimate. Never a miss on
a figure the company didn't print. Both-beat splits keep Nasdaq's pair (0136's AMD/CRM tests). The GAAP label on the
upcoming estimate (hero card, Read, drawer, unfurl) and the Dec 7–18 sweep moved to **0149**.

## Acceptance criteria
- [ ] Live `/api/ticker/CHWY`: the `2026-09-09` row is either $0.18 → $0.20 (a beat) or marked basis-differs. Never `epsA` 0.16 with a negative surprise. `beatRate` doesn't count it as a miss.
- [ ] ~~Live `/t/CHWY` at 390×844 and 1440×900: the EPS estimate is labelled GAAP (or the basis is named) on the hero card. `og:description` names the basis.~~ Moved to 0149.
- [ ] ~~After Dec 9: Chewy's verdict compares figures on one basis (both GAAP or both adjusted), stated on the drawer row and the sheet.~~ Moved to 0149.
- [x] Unit test with the Chewy rows above (Nasdaq 0.18/0.16, Finnhub 0.18/0.20 GAAP) gives no miss. 0096's CRWD/SNOW/ZS tests and 0094's KSS/M still pass.
- [ ] ~~The PR lists the other Dec 7–18 reporters the GAAP-basis test flags.~~ Moved to 0149.

## Test plan
Worker vitest on the history join with the Chewy fixture. e2e at 390×844 on a routed sheet that checks the basis label.

## Out of scope
Sourcing an adjusted consensus (no free source; never invent one). Revenue basis.
