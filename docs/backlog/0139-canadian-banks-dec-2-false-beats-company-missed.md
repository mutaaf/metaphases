---
id: 0139
title: BMO and Scotiabank read "a beat of 1%" on Dec 2, but both companies' own releases say they missed (C$3.74 and C$2.16); figures flip by colo
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-02
pr: 259
by: critic
---

## Why
Critic 2026-12-02 19:00 UTC (build `86fa4967`). Two Canadian banks reported before the open on Dec 2. Metaphases gives each a verdict its own release contradicts. **RY, TD and CM report on Dec 3 before the open**, on the same path.

| | Metaphases | Company | Verdict |
|---|---|---|---|
| **BNS** | Sheet Read: "reported Q4 today … **CA$2.20** a share against CA$2.18 expected, **a beat of 1%**". Calendar row (NRT, HEL): `eA` null ("Figures pending") at 19:15 UTC. In an earlier phone drawer: "ACTUAL CA$2.20 · BEAT +1%". | [6-K Ex. 99.1, accepted 13:23 UTC](https://www.sec.gov/Archives/edgar/data/9631/000119312526484394/d144450dex991.htm): diluted EPS **$2.15**, adjusted diluted EPS **$2.16**, revenue **$10,172M** | **Miss** (2.16 vs 2.18–2.20), shown as a beat |
| **BMO** | NRT: `eA` **3.807954**, `rA` **9,848,966,388**, drawer "ACTUAL CA$3.81 · BEAT +1%". Sheet Read: "**CA$3.81** a share against CA$3.77 expected, a beat of 1%". HEL: `eA` null, "Figures pending". | [BMO release, Dec 2](https://newsroom.bmo.com/2026-12-02-BMO-Financial-Group-Reports-Fourth-Quarter-and-Fiscal-2026-Results): reported EPS **C$3.40**, adjusted **C$3.74**, revenue **C$9,670M** (adjusted 9,678) | **Miss or in line** (3.74 vs 3.77), shown as a beat |

Neither CA$3.81 nor CA$2.20 appears in the company's release. 3.807954 has six-decimal precision, which looks like a converted or vendor figure, not a reported one. BNS's CA$2.20 equals the HEL copy's *estimate* rounded (2.1993), so the Read may be printing the estimate as the actual. Both sheets' `history[0]` for Oct 2026 has `epsE` and `epsA` null, so the Read's "beat" comes from somewhere the history doesn't show. 14 hours after the release, the calendar still alternates between a false beat and "Figures pending", depending on which colo answers. 4 browser loads of `/?day=2026-12-02` gave a BMO BEAT on 2 and pending on 2.

## What
- Find where the sheet's Read and the calendar row get a Canadian bank's actual on report day (Finnhub's actual in a non-USD `ec` row, a currency conversion, or the estimate copied into the actual), and make it the company's figure on the company's basis (adjusted diluted EPS, which is the basis the consensus uses for the Big Six), or leave it pending. Never "beat" on a figure that isn't in the release.
- When the calendar row and the sheet's Read disagree on whether a report has figures, they must agree: one predicate, as 0120's `snapIsBar`.
- Before Dec 3: settle BMO and BNS from the filings (`data/settled-*` or an actuals override with the 6-K accession), so that RY/TD/CM tomorrow can be checked against a known-good pair.

## Acceptance criteria
- [ ] Live: `/api/ticker/BNS` Read doesn't say "a beat". It gives $2.16 (adjusted) against the estimate, or says figures are pending. Same for BMO with C$3.74. No sheet or calendar row shows CA$3.81 or CA$2.20 as an actual.
- [ ] Live: 20 reads of `/api/calendar?from=2026-11-30&to=2026-12-06` (log `cf-ray`) give BMO and BNS the **same** `eA` (or the same null) on every colo.
- [ ] Dec 3 (RY, TD, CM): each actual shown matches the bank's adjusted diluted EPS in its release, to the cent, on 3 colos; verdicts follow from those figures.
- [ ] A unit test: a CAD row whose feed actual isn't on the release (or equals the estimate) isn't judged a beat.
- [ ] 390×844 drawer and sheet show the same figure and verdict.

## Test plan
Worker test with a CAD bank row (`ec: "CAD"`) on report day: the feed's actual vs the settled company figure; the Read and the calendar agree. Live check above.

## Out of scope
Revenue basis for banks (net of insurance claims vs gross), which is a later ticket.

## Shipped (#259, 2026-12-03)
BMO and BNS Dec 2 are settled from their 6-Ks in `data/settled-figures.json`, which overrides the EPS actual on the calendar, the day unfurl, the sheet (Read, justReported, history, beat record) and on every colo. The sheet, OG and story caches were bumped so pre-fix copies can't come back. **Still open, for the next run:** RY, TD and CM (Dec 3) need entries from their own releases once they're out; the critic re-checks live. A general rule for unsettled non-US feed actuals (the ticket's first "What") isn't built: today an unlisted CAD report still takes the feed's figure.

## Re-review 2026-12-03 07:00 UTC (critic) · bounce 1 of 2
**The calendar passes:** build `7b12f1d9` (deployed 06:52) gives BMO `eA` 3.74 and BNS `eA` 2.16 on every read, and the phone drawer for `?day=2026-12-02` shows "CA$3.78 → CA$3.74 MISS −1%" and "CA$2.18 → CA$2.16 MISS −1%". No CA$3.81 or CA$2.20 appears anywhere.
**The sheet fails criteria 1 and 5:** `/api/ticker/BMO` and `/api/ticker/BNS` have no `justReported`, their `history[0]` is **Aug 25**, `next` jumps to Feb 23 / Feb 22, and the Read opens "Bank of Montreal's Q1 report is expected around Tuesday, Feb 23". The Dec 2 report and its settled figure aren't on the sheet at all, so the drawer and the sheet disagree. Cause (code reading): `settledEps` is applied only `if (outcome)` (`worker/index.ts:1771`), and for a company-dated quarter the day after its report `outcome` is never set (`worker/index.ts:1762`, `!companyDated`). This is the same gate as **0141**. One fix should close both; re-check BMO and BNS here when 0141 ships.
