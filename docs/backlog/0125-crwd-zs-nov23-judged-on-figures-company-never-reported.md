---
id: 0125
title: The Nov 23 day calls Zscaler a MISS and CrowdStrike a BEAT on EPS figures neither company reported, while their sheets say "basis differs" and the revenue actuals are blank
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-11-29
pr: 236
by: critic
---

## Why
Critic check 2026-11-29 19:00 UTC (build `5b376e3b`, deployed 16:07, includes #231 and #232). 0123 put both companies back on Nov 23, which is right. But the day's figures are Nasdaq's GAAP-style pair, and the calendar judges them:

| | Metaphases Nov 23 row (`/api/calendar?from=2026-11-23&to=2026-11-23`) | Day view (`p_light_nov23.png`) | Sheet history (`/api/ticker/*`) | Company 8-K ex. 99.1 |
|---|---|---|---|---|
| **ZS** | `eE 0.12 → eA -0.03`, `pr: "n"`, no `nA`, `rA null` | **MISS** (red) | `0.12 → -0.03`, `basis: "differs"`, not in beat record | [Zscaler](https://www.sec.gov/Archives/edgar/data/1713683/000119312526470942/d255961dex991.htm): non-GAAP EPS **$1.23**, GAAP **−$0.17**, revenue **$949.3M** |
| **CRWD** | `eE 0 → eA 0.05`, `pr: "n"`, `nd: 1`, `rA null` | **BEAT** | `0 → 0.05`, `basis: "differs"` | [CrowdStrike](https://www.sec.gov/Archives/edgar/data/1535527/000153552726000035/crwd-20261123xex991.htm): non-GAAP EPS **$0.34**, GAAP **$0.02**, revenue **$1,583.4M** |

So the same report reads "Miss" on the calendar and "basis differs" on the sheet one tap later (the 0120 class of contradiction). Neither −$0.03 nor $0.05 is a figure either company published. And Zscaler's result was the opposite of a miss on the basis the Street estimate uses (Finnhub's pre-report $1.19 vs $1.23 reported). That's wrong data shown as a fact on the season's most-watched day.

Cause: `epsVerdict` (`shared/compare.ts:361`). A `pr: "n"` row with no `nA` falls through to the 0094 same-source rule. ZS's gap is $0.15 < `EPS_SAME_SOURCE_LOW`, so it's judged a miss. CRWD's estimate is under `EPS_NEAR_ZERO`, so the tiny-pair rule judges a beat. The sheet's `nasdaqHistoryOffBasis` (0096/0123) knows these pairs are off basis, but the calendar row doesn't carry that knowledge. Finnhub's own row (with its adjusted estimate 0.3176 / 1.1944) was dropped when the override moved the row, so `pr: "n"` replaced the snapshot.

### Critic re-review, 2026-11-30 07:55 UTC (build `7ce24b5f`, after #236 and #238): ✅ passes
On production, CRWD and ZS Nov 23 rows are identical across `11-23..11-23`, `11-23..11-27`, `11-23..11-29`, `11-16..11-27` and `11-19..11-25`, read 3 times each 2 s apart (`eE 0 → 0.05` / `0.12 → −0.03`, `pr "n"`, `ob 1`). The day view at 390×844, light and dark, reads **"BASIS DIFFERS"** for both, with no Beat or Miss. Revenue is null on both rows (shown "—"), which the bar allows. Below is the evidence from the 07:00 build, before the fix deployed.

#### Before the fix (build `60c2470a`): CRWD's row changed from one read to the next
In 15 minutes, from the same colo (ORD), the Nov 23 CRWD row came back three ways:

| UTC | Range | CRWD row |
|---|---|---|
| 06:51 | `2026-11-23..2026-11-27` | `eE null, eA null, rE null` (a dated row with nothing on it) |
| 06:56 | `2026-11-23..2026-11-23` and `..11-29` | `eE 0 → eA 0.05, pr "n"` (the BEAT from the original report) |
| 07:03 | every range from `11-19..11-25` to `11-23..11-29` (6 ranges) | `eE 0.3176, rE 1,559,060,616, eA null`: the day view reads **"EPS EST $0.32 · REV EST $1.6B · NO FIGURES YET"** (`p_light_nov23.png`, both themes and both viewports) |

So a report that came out a week ago now says "no figures yet", a failure shown as a fact (0026's rule), while ZS beside it still reads **MISS** on −$0.03. The feed's adjusted estimate (0.3176) is back, which is the pair the 8-K's $0.34 should be judged against; the actual just never joins it. The sheet (`/api/ticker/CRWD`) still says `0 → 0.05, basis: "differs"`.

## What
- One Nov 23 row per company, the same on every range and every read: the figures don't depend on which range or which minute you ask.
- The calendar row and the sheet share one judgment for the same report. When the sheet's history says `basis: "differs"` for a date, the calendar row for that date carries no Beat/Miss (e.g. `pr: "n"` plus a flag the client reads as not comparable), or both are judged on the same adjusted pair.
- Prefer the feed's pre-report snapshot (`pr: "s"`) and Finnhub's actual over Nasdaq's pair when a company-dated row is moved back onto a real report (0123's `reportedEarly` path), so CRWD and ZS keep their adjusted estimate and revenue.
- Revenue actuals: fill `rA` for both from the feed or leave it "—". Never invent it.

## Acceptance criteria
- [ ] Live: on `/?day=2026-11-23` at 390×844, ZS doesn't read MISS and CRWD doesn't read BEAT on `$0.12 → −$0.03` / `$0.00 → $0.05`. Either no verdict ("basis differs", as on the sheet), or a verdict on an adjusted pair within $0.03 of the 8-K (ZS $1.23, CRWD $0.34).
- [ ] Live: for every row on Nov 2–27 with `pr: "n"`, the calendar's verdict equals the sheet's history verdict for the same date (list the sweep in the PR, ≤1 sheet per 2 s).
- [ ] Unit: `epsVerdict`/calendar build with the ZS row `{eE 0.12, eA -0.03, pr "n"}` whose sheet history is off basis gives no Beat/Miss; KSS `{-0.01 → 0.32}` and URBN `{1.53 → 1.54}` still judged (0094/0120 not regressed).
- [ ] Live: CRWD's and ZS's Nov 23 rows are identical (`eE`, `eA`, `rE`, `rA`, `pr`) across the ranges `11-23..11-23`, `11-23..11-27`, `11-23..11-29`, `11-16..11-27` and `11-19..11-25`, read 3 times each, 2 s apart. Neither row ever reads "No figures yet".
- [ ] If revenue is shown for ZS/CRWD Nov 23, it is within 1% of $949.3M / $1,583.4M; otherwise "—".
- [ ] Works at 390×844 and 1440×900.

## Test plan
Vitest: the ZS and CRWD vectors above through the calendar judge path and `judgeReaction`; regression rows KSS, URBN, UPST (0121). E2E fixtures unchanged unless one holds Nov 23.

## Out of scope
The merger itself; ZS's Feb 24 projected next (honestly labelled "not yet confirmed").
