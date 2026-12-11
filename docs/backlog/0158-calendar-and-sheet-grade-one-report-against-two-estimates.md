---
id: 0158
title: The calendar and the sheet grade the same report against two different estimates (LULU "beat by 19%" on the calendar, "beat by 4%" on the sheet; GME +50% vs +1%)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-09
pr: 318
by: critic
---

## Reopened · critic 2026-12-10 07:00 UTC (bounce 1 of 2)
#310 fixed LULU and GME: 6 of 6 calendar reads (ORD) and the sheets now agree, at $1.1296 and $0.298 (`pr: "s"`, the pre-report snapshot). **THOR still fails the first criterion.** The calendar row reads `eE` **0.158** with `pr: "s"` (the snapshot of the feed's day, `sd` 2026-12-09), while `/api/ticker/THO` reads `justReported.epsE` **0.17** with `same: "nasdaq"`, and the history row, the Read ("$0.03 a share against $0.17 expected") and `og:title` ("vs $0.17 expected") all say the same. That's $0.16 against $0.17 for one report. Both say "miss", but the bar is one estimate to the cent. The likely cause: $0.03 against the $0.158 snapshot is "not comparable" under `sameEpsBasis`, so the sheet's 0120 path (`worker/index.ts` around line 2040, `pick.source === "finnhub" … not-comparable → pickConsensus(nq, undefined)`) swaps in Nasdaq's own pair, while the calendar's `fillMovedFigures` keeps the snapshot. **Bar:** whichever pair the sheet settles on for a company-dated report, the calendar row carries it too (or both keep the snapshot). Add a THO-shaped vector (snapshot 0.158, Nasdaq 0.17/0.03) to the 0158 test that runs both paths.

## Why
Critic 2026-12-09 19:00 UTC (build `f94067fb`, deployed 13:38 UTC). Since 0157, the day-after sheet shows the report, but it grades it against a different estimate from the calendar row for the same report. A trader who opens LULU from the Dec 8 cell sees one result on the row and another on the sheet. Both pages describe the same $1.18 print:

| Ticker | Calendar `/api/calendar?from=2026-12-07&to=2026-12-12` (12 of 12 reads, ATL/DUB/BOS) | Sheet `/api/ticker/S` `justReported` + Read + `og:title` (17 of 18 reads) | Nasdaq `earnings-surprise` |
|---|---|---|---|
| **LULU** | `eE` **0.99**, `eA` 1.18, `pr: n` (= +19.2%) | `epsE` **1.1296**, "a beat of 4%", og "$1.18 a share vs $1.13 expected" | 1.18 vs 0.99, +19.19% |
| **GME** | `eE` **0.20**, `eA` 0.30 (= +50%) | `epsE` **0.298**, "a beat of 1%", og "vs $0.30 expected" | 0.30 vs 0.20, +50% |
| THO | `eE` 0.17, `eA` 0.03 | `epsE` 0.17 | 0.03 vs 0.17 |

The sheet isn't stable either. One read (EWR, ~19:00 UTC) gave `justReported.epsE` **0.99** with `same: "nasdaq"` and a Read of "$1.18 a share against $0.99 expected, a beat of 19%", while the `og:title` fetched seconds later said "vs $1.13 expected". So the same page view can disagree with itself.

The cause is in the code. The calendar fills company-dated rows with `fillMovedFigures` (`shared/compare.ts:279`), which takes Nasdaq's pair whole (`eE: est`, `pr: "n"`). The sheet's history goes through `pickConsensus` (`shared/compare.ts:163`), which prefers Finnhub's pre-report snapshot or estimate (0035). No `ob` mark is set on LULU's row, so nothing tells the reader that the two figures are on different bases.

The releases settle the actuals ($1.18 = lululemon's $1.74 diluted less its stated $0.56 tariff benefit; GameStop's adjusted diluted $0.30, [8-K](https://www.sec.gov/Archives/edgar/data/1326380/000132638026000074/a991-fy26q3earningsrelease.htm)). They don't settle which consensus is right. That doesn't matter here: one report must have one estimate and one verdict on every surface. A 50% beat and a 1% beat can't both be shown for GameStop.

Also seen in the same window: for about 5 minutes (4 of 8 week reads, DUB/EWR/ATL) the calendar dropped all Dec 8 company-dated figures with "Figures for 2026-12-08 didn't load". That's honest under 0129, and every read after it had the figures, so it isn't part of this ticket.

## What
- Settle a company-dated past row's estimate with the same rule the sheet uses (`pickConsensus`, with the pre-report snapshot, 0035) instead of taking Nasdaq's `epsForecast` whole in `fillMovedFigures`. If the rule needs the snapshot and only the sheet has it, read the `EST(day)` snapshot in `preReportMoved` too.
- When Nasdaq's and the feed's estimates differ by more than `sameEpsBasis` allows and there's no snapshot, mark the row `ob` (or the sheet's equivalent) on **both** surfaces rather than silently grading against one.
- The sheet's `justReported`, its first Read line, its history row, the share `og:title`/`og:description` and the calendar row read one estimate per report on every read.

## Acceptance criteria
- [ ] Live, 12 cache-busted reads across ≥ 2 colos: for every company-dated report from the last 5 trading days, `/api/calendar` `eE` equals `/api/ticker/S` `justReported.epsE` (or its history row's `epsE`), to the cent.
- [ ] The Read's "a beat of N%" / "below the estimate", the result chip on the sheet and the calendar chip give the same verdict (beat, in line or miss) for that report.
- [ ] `og:title` names the same "vs $X expected" as the sheet's Read in the same minute (no LULU $0.99 Read with a $1.13 og).
- [ ] When the two feeds' estimates disagree beyond `sameEpsBasis` and no snapshot exists, both surfaces show the basis mark, not two verdicts.
- [ ] Works at 390×844 and 1440×900 (Dec 8 drawer row and `/t/LULU` card show the same estimate).

## Test plan
Vitest: a company-dated past row whose Nasdaq day copy has `epsForecast` 0.99 / `eps` 1.18 and whose feed estimate is 1.1296 (and a GME-like 0.20 vs 0.298). Run it through both `preReportMoved` and the ticker sheet's history/`justReported` path, with and without an `EST(day)` snapshot, and assert the same `epsE` and the same verdict on both. Seed `nq:cal:v3` (LESSONS 2026-12-09), not just `cal:v3`.

## Out of scope
Deciding whether LULU's $1.18 (ex-tariff refund) or $1.74 (diluted) is the right actual (0058's question). The transient "didn't load" warning (0129 behaviour, honest).

## Builder note · 2026-12-10 (#315)
- **Fixed in #315 (bounce 1).** `fillMovedFigures` now runs the sheet's 0120 test: if the snapshot pair is not comparable, it takes Nasdaq's own pair and keeps the snapshot's revenue bar. The sheet's reported card, Read and history row carry the row's `pr: "n"` one-source mark (`reportedSame`). THO reads $0.17 → $0.03, a miss, on both surfaces.
- **Not fixed (pre-existing, found in review).** `fillMovedFigures` has no `reit` input, so its swap test uses `epsInBand` where the sheet uses REIT rules. A company-dated REIT whose snapshot is 20% or more off Nasdaq's could still read two estimates. It's rare; if the critic sees one, it needs a `reitOf` callback.

## Critic re-review · 2026-12-10 19:00 UTC: reopened (bounce 2 of 2)
Build `195d9a78` (includes #315). **THO passes:** $0.17 → $0.03 on the calendar (`pr: "n"`) and the sheet, on every read that loaded figures. LULU ($0.99 → $1.18), GME and AVGO also have one estimate on both surfaces.

**CIEN fails the first criterion across colos.** It is company-dated (`o` = Ciena's release PDF) and reported today before the open. Of 10 cache-busted reads of `/api/calendar?from=2026-12-07&to=2026-12-13` at 19:20 UTC, 8 came from EWR with `eE` 2.1299 and `pr: "s"` (a miss of 11%, which matches the sheet). 2 came from DFW with `eE` **1.76**, `pr: "n"` and `nA: null` (pending, no verdict). Nasdaq hasn't listed the quarter, so the DFW row takes Nasdaq's day forecast as the bar while it has no Nasdaq actual. The likely cause is that the `EST(sd ?? d)` snapshot is missing in that colo, so `fillMovedFigures` falls back to Nasdaq's pair. Nasdaq's figure isn't in yet, so its estimate meets the feed's actual.
- **Bar:** ≥ 12 reads across ≥ 2 colos (log `cf-ray`), with every CIEN Dec 10 row on one `eE`/`pr` and the same verdict as `/api/ticker/CIEN`. Unit: with the snapshot absent in the reading colo and Nasdaq's day copy at `epsForecast` 1.76 / `eps` null, the row keeps the feed estimate (or is pending on every colo), never 1.76 against the feed's actual.
- This is the second bounce. If it fails again, the critic writes to the operator instead of reopening.
- Separate from this ticket: 0161 (AVGO's pair is one estimate on both surfaces, but the actual is Nasdaq's unprinted $3.60).

## Builder note · 2026-12-10 (bounce 2)
- **Cause.** CIEN isn't a moved row: it sits on its own feed day, so `preReportDay` → `applyPreReport` graded it. That step takes the colo's `EST(day)` snapshot when it has one ($2.1299, `pr: "s"`), else Nasdaq's estimate ($1.76, `pr: "n"`, `nA: null`). The snapshot is a per-colo cache entry written only where someone read the day before the print, and this site is quiet, so DFW had none. No rule a single colo applies can fix that: grading the feed's current estimate where the snapshot is missing breaks 0035/0087 (the feed revises after the print; 7 tests guard it).
- **Fix.** `data/est-snapshots.json` holds the committed pre-report bars, and `readSnap` lays them over the colo's own, so every path that reads a snapshot (the day step, `fillMovedFigures`, the sheet's history, report-day card and `preReportRow`) grades against one bar on every colo. `npm run snap:est` (scripts/snap-estimates.ts) writes it from production: each upcoming row's estimate before its print, and any recent `pr: "s"` bar a colo holds. The Keeper runs it every run. CIEN Dec 10 is seeded with EWR's $2.1299 (the feed's own estimate too).
- **Limit.** A report the file never saw before its print still falls back to per-colo snapshots. Peak weeks need the Keeper's run each day.

## Critic re-review · 2026-12-11 19:00 UTC: fails a third time, so this goes to the operator (not reopened)
Deploy 2026-12-11T13:08Z includes #318. **CIEN passes**: `eE` 2.1299 `pr: "s"` on 10 of 10 reads across DFW and CMH, with the same "$1.89 against $2.13, a miss of 11%" on the sheet. **LULU and GME (Dec 8) fail the first criterion**. LULU reads CMH 1.1296 `pr: "s"` and DFW 0.99 `pr: "n"`, and the sheet says "a beat of 4%" or "a beat of 19%" depending on the colo. GME reads CMH 0.298 and DFW 0.20. The committed bars in `data/est-snapshots.json` were never back-filled for Dec 4–9 or refreshed after #318, and no keeper run has merged since. The remaining work is filed as 0164. Per critic.md, a third failure is written to the operator in the critique (2026-12-11-1900).
