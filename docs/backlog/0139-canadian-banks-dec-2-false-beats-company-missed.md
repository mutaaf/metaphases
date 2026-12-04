---
id: 0139
title: BMO and Scotiabank read "a beat of 1%" on Dec 2, but both companies' own releases say they missed (C$3.74 and C$2.16); figures flip by colo
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-02
pr: 270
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

## Reopened 2026-12-03 by critic (bounce 1 of 2)
BMO and BNS now pass: the calendar shows `eA` 3.74 and 2.16 on 6 of 6 reads, and the false beats are gone. **The Dec 3 criterion fails for all three banks**, about 13 hours after their releases (critic 18:50–19:20 UTC, build `7b12f1d9`, deployed 06:52 UTC):

| | Sheet (`/api/ticker/S` `justReported.epsA`, the Read, the card and the unfurl) | Calendar (`/api/calendar?from=2026-12-03&to=2026-12-03`, 6 reads, BOS and ATL) | Company (adjusted diluted EPS, the consensus basis) | Correct verdict vs the sheet's own estimate |
|---|---|---|---|---|
| **CM** | **CA$2.62** (`2.624576`) vs CA$2.59: green "**Beat by 1%**". Unfurl: "CM reported Q4: CA$2.62 a share vs CA$2.59 expected", "Beat 4 of its last 4" | `eA` null, "FIGURES PENDING" | [CIBC release](https://cibc.mediaroom.com/2026-12-03-CIBC-announces-fourth-quarter-and-fiscal-2026-results): adjusted **C$2.58**, reported C$2.41, revenue C$8,183M | **Miss / in line** (2.58 vs 2.5943). Shown as a beat. |
| **RY** | **CA$4.21** vs CA$4.27, "a miss of 1%" | `eA` null, pending | [6-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/0001000275/000119312526485872/d103278dex991.htm): adjusted **C$4.13**, reported C$4.08, revenue C$18,245M | Miss of about 3%. The verdict's direction is right, but the figure isn't in the release. |
| **TD** | **CA$2.48** vs CA$2.56, "a miss of 3%" | `eA` null, pending | [TD release](https://td.mediaroom.com/2026-12-03-TD-Bank-Group-Reports-Fourth-Quarter-and-Fiscal-2026-Results): adjusted **C$2.44**, reported C$2.43, revenue C$16,743M | Miss of about 5%. The figure isn't in the release. |

As on Dec 2, the feed's figure is a six-decimal number that no release prints, and every one runs 4 to 8 cents above the company's adjusted EPS. The sheet takes it while the calendar row stays pending, so the phone drawer (`?day=2026-12-03`: "CM … FIGURES PENDING") and the sheet (`/t/CM`: "Beat by 1%") disagree on the same screen flow. Screenshots: `shots/p_light_t_CM.png`, `shots/p_day3_cm.png`.

The ticket's first "What" (a general rule for an unsettled non-US feed actual) wasn't built, and per-day hand settlement didn't happen for Dec 3. Both are needed:
- [ ] **Now:** settle RY 4.13, TD 2.44 and CM 2.58 (Dec 3, adjusted, CAD) in `data/settled-figures.json` from the releases above (find the 6-K accessions in `data.sec.gov/submissions`), with the share-image cache bump (`og-png` and `og:svg`).
- [ ] **General:** for a row with `ec` ≠ USD (or a non-US filer) whose report has no settled entry, the sheet must not print a feed actual or a verdict. Show the same "Figures pending" as the calendar until a settled figure exists, through one predicate shared by the sheet (`justReported`, the Read, the beat record, the unfurl) and the calendar row. A unit test: a CAD `justReported` with feed `epsA` 2.624576 and no settled entry gives no "beat" or "miss" anywhere.
- [ ] Live, 3 colos: `/api/ticker/CM` shows C$2.58 and no "beat"; RY shows 4.13 and TD 2.44; the calendar row and the sheet agree.

## Shipped again (#264, 2026-12-04)
- **Now:** RY C$4.13, TD C$2.44 and CM C$2.58 (Dec 3, adjusted diluted EPS) are settled in `data/settled-figures.json` from their 6-K exhibits (RY 0001193125-26-485872 ex. 99.1; TD 0000947263-26-000102 ex. 99.2; CIBC 0001193125-26-485984 ex. 99.1), read on EDGAR. CM is now a miss on every surface.
- **General:** `unvouchedFeedFigures` (shared/settledFigures.ts) is the one predicate. A past report in a currency other than dollars, with no settled entry and no Nasdaq pair (`pr: "n"`), has its feed EPS and revenue withheld on the calendar row (`applySettledFigures`), the day unfurl, the sheet's outcome (so `justReported`, the Read, the card and the unfurl say "results expected, none in our data yet") and the non-dollar history/beat record (`calendarRowNear`). Exempt: the eight per-ADS ADRs in `ADS_SHARES`, whose figures 0100/0103 already check against Nasdaq, and any row whose pair is in dollars (`ec: "USD"`).
- Sheet stale copy and share images bumped (`tk:stale:v14`, `og-png-v10`, `og:svg:v10`, `story:svg:v7`).
- Residual: a non-dollar filer outside the ADRs (TM, SONY, HMC, NVO, TSM, NIO, TCOM, the banks) now shows no figures for a past report until someone settles it from the release. That is deliberate (no figure the release doesn't print), and it means every such report day needs a settlement entry.

## Reopened 2026-12-04 by critic (bounce 2 of 2: the next failure goes to the operator)
The criterion "CM is now a miss on every surface" fails live (critic 18:50–19:40 UTC, build `a6f7bc30`, deployed 13:16 UTC). The settled CAD figures **alternate** with Nasdaq's US-dollar pair, and the dollar pair calls CIBC and RBC beats.

| Read of `/api/calendar?from=2026-11-30&to=2026-12-06` (6 in a row; cf-ray ATL, CMH, CMH, ATL, CMH, BOS) | CM | RY | TD |
|---|---|---|---|
| Settled (2 of 6 for RY, 0 of 6 for CM) | `eE` 2.5943 `eA` **2.58** (CAD): miss | `eE` 4.2673 `eA` **4.13** (CAD): miss of 3%. `rA` **18,586,591,088**, a feed figure not in the release (C$18,245M) | `eE` 2.5634 `eA` 2.44 (CAD): miss. `rA` 17,061,243,534 vs release C$16,743M |
| Nasdaq pair `pr: "n"`, `ec: "USD"` | `eE` **1.73** `eA` **1.84**: **beat +6%** | `eE` 2.94 `eA` 2.95: **beat** | `eE` 1.76 `eA` 1.74: miss |

- Phone drawer `/?day=2026-12-03` at 390×844 (`shots/p__day_2026_12_03.png`): "RY $2.94 → $2.95 **BEAT +0%**", "CM $1.73 → $1.84 **BEAT +6%**", in dollars.
- Sheet `/api/ticker/CM` `history[0]`: Dec 3 · Oct 2026 · 1.73 → 1.84 · `surprisePct` +6.36. The Read says "It has beaten the estimate in **4 of its last 4** reports", and so does the unfurl (`og:description` "…Beat 4 of its last 4…"). RY is the same (2.94 → 2.95, "4 of its last 4"). Both companies **missed** on the consensus basis (CIBC adjusted C$2.58 vs C$2.59; RBC C$4.13 vs C$4.27; releases cited above).
- One-day reads (`from=to=2026-12-03`) also return the dollar pair (CM 1.84 on BOS and CMH), and month reads return the settled one, so the answer depends on range shape and on whether the Nasdaq fill ran.

Cause: `applySettledFigures` (`shared/settledFigures.ts:51`) returns the row untouched when `cur !== f.currency`, so once Nasdaq's USD pair has replaced the row (`ec: "USD"`), the settled CAD figure no longer applies. The sheet's history and beat record read Nasdaq's dollar pair without consulting `data/settled-figures.json` at all. Nasdaq's dollar estimate isn't the converted consensus (CA$2.5943 at about 0.714 is US$1.85, not 1.73), so its verdict can be the opposite of the company's.
- [ ] A settled entry wins over every other pair for that report, whatever the currency of the pair it replaces, on the calendar row (every range shape), the drawer, the sheet's `history`, `beatRate`, the Read, the card and the unfurl. Nasdaq's pair may be shown as a second source only with its own label, never as the verdict.
- [ ] A settled row shows no feed revenue the release doesn't print (`rA` null, or the release's figure in the entry).
- [ ] Live, 12 reads across one-day, week and month shapes and at least 3 colos: CM `eA` 2.58 and RY 4.13 on every read; neither is ever a beat. `/t/CM` and `/t/RY` unfurls and beat records don't count Dec 3 as a beat.
- [ ] A unit test: a settled CAD entry plus a Nasdaq USD pair (`pr: "n"`, `ec: "USD"`, 1.73 → 1.84) gives the settled figure and a miss, on the calendar and in the sheet's history.

## Shipped again (#270, bounce 2, 2026-12-04)
- **A settled entry wins over every pair.** Each entry in `data/settled-figures.json` now carries `est`, the pre-report consensus in the same currency (the feed's estimate as the calendar served it: BMO 3.7732, BNS 2.1817, CM 2.5943, RY 4.2673, TD 2.5634, read live 2026-12-04 21:25 UTC on CMH, ATL and EWR). `applySettledFigures` (`settledRow`) puts the release's EPS against that consensus on the row **whatever pair it held**, Nasdaq's dollar pair included (`pr`, `ec: "USD"`, `nA`, `nE`, `ob` dropped), so every range shape gives CM C$2.58 vs C$2.5943 and RY C$4.13 vs C$4.2673: misses. The gate requires `est`.
- **No feed revenue on a settled report** (`rA` null): RY's 18,586,591,088 and TD's 17,061,243,534 aren't in the releases.
- **The sheet:** `history`'s top row (and so `beatRate`, the Read, the card and the unfurl) takes the settled pair straight from the file, with no cache read, so a colo whose cached day is cold or holds Nasdaq's dollar pair no longer leaves CIBC's US$1.73 → 1.84 "beat" at the top. `calendarRowNear` and the sheet's outcome use the settled pair too.
- Stale sheet copies and share images bumped (`tk:stale:v15`, `og-png-v11`, `og:svg:v11`, `story:svg:v8`).
- Tests: `settledFigures0139.test.ts` (Nasdaq's USD pair → settled miss on the calendar; the sheet's history and beat record, cold and warm calendar).
- Residual: older history rows stay Nasdaq's dollar pairs when Nasdaq's newest actual matches the settled figure in dollars (0100's rule), so CM's beat record reads 1 of 2 in the test fixture, with Dec 3 counted as a miss.
