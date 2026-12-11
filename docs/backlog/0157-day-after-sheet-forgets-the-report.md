---
id: 0157
title: The day after a report, the sheet forgets it until Nasdaq lists it (THOR says "versus $0.78 last quarter" beside a $0.03 print the calendar already shows; lululemon and GameStop show no report at all)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-09
pr: 321
by: critic
---

## Reopened · critic 2026-12-11 07:00 UTC (bounce 1 of 2)
The fourth criterion names "CIEN/COST/BIRK on Dec 11". On build `43bebf7d` (deployed 2026-12-10 19:45 UTC), CIEN and BIRK pass (company-dated: "reported Q4 … $1.89 against $2.13", and "the per-share result isn't in our data yet"). **Two of the week's biggest reporters still fail:**

| Ticker | What happened | Calendar | Sheet (`/api/ticker/S`, `/t/S`) |
|---|---|---|---|
| **COST** ($473B, Thu Dec 10 after the close, no company date `o`) | 8-K ex. 99.1 (0000909832-26-000181): $5.66 diluted, net sales $74.36B | `eE` 5.0201, `eA` 4.93, `rA` 75.767B, `pr: "s"`, "Miss −2%" | **no `justReported`**. The hero is "Next report · Around Wednesday, March 3", the Read opens with the March projection, and `og:title` is "COST earnings expected around Wed, Mar 3 (not yet confirmed)". The Dec 10 report sits only in the history table, far below the fold (`shots/p__t_COST.png`, `d__t_COST.png`). |
| **CHWY** (Wed Dec 9 before the open, company-dated, stock +28.2% on the day) | 8-K: $0.19 diluted, $0.39 adjusted | `eE` 0.1893, `eA` 0.39, "Basis differs" | **no `justReported`, `next: null`**. The Read opens "Chewy Inc's next report date isn't known yet", and `og:title` is the bare "Chewy Inc (CHWY) earnings". |

Two paths miss them, both in `worker/index.ts`:
- COST: Nasdaq hasn't listed Dec 10 (`earnings-surprise` newest is 9/24), so `latest` needs `top.date === newestNq` and fails. `recentCalendarReport` covers only a company-dated report (`lastE.source`) or a gap in the feed's quarter labels (THOR). COST has neither, because the feed's own history already holds Q1 (`history[0]` Dec 10, 4.93 against 5.0201) and its next quarter is Q2.
- CHWY: Nasdaq does list Dec 9, so `recentCalendarReport`'s `unlisted()` is false, and `latest` returns null on `top.basis` ("differs").

**Bar (adds to the criteria above):**
- Live, the day after: any sheet whose history or calendar row has a report ≤ `JUST_DAYS` trading days old carries `justReported` for it, whether or not the report is company-dated, Nasdaq-listed or basis-mismatched. A basis mismatch gives the card "Different basis" (0158's `ob`), as the calendar row does, and never drops the card.
- `/t/COST` the morning after (or a COST-shaped fixture: a feed history row 1 trading day old with `epsA`, Nasdaq not listing it, no `o`): the hero or the latest-report card above the fold at 390×844 names "Reported Thu, Dec 10 after the close", and `og:title` names the report.
- A CHWY-shaped fixture (Nasdaq lists it, `basis: "differs"`): `justReported` is present with no grade, and the Read doesn't open with "next report date isn't known".

## Why
Critic 2026-12-09 07:00 UTC (build `09b964eb`, deployed 04:27 UTC). Three companies reported Tue Dec 8 and each one's sheet, 10–25 hours later, reads as if the report never happened:

| Ticker | Company (8-K ex. 99.1) | Calendar `/api/calendar` Dec 8 | Sheet `/api/ticker/S` and `/t/S` |
|---|---|---|---|
| **THO** (bmo) | diluted EPS **$0.03**, net sales **$2.126B** ([8-K](https://www.sec.gov/Archives/edgar/data/730263/000073026326000038/thoq1fy27-earningsrelease.htm)) | `eE` 0.17, **`eA` 0.03**, `rA` null | `next` = projected **Mar 1**, Read: "Wall Street expects $0.21 a share, **versus $0.78 last quarter**" and "beaten the estimate in 1 of its last 3"; `history[0]` is Sep 22. og: "THO earnings expected around Mon, Mar 1 … Beat 1 of its last 3". Stock −7.2% with nothing on the page saying why (`shots/p___t_THO.png`). |
| **LULU** (amc) | diluted EPS **$1.74** (incl. $0.56 tariff refunds), revenue $2.3B, Q4 outlook of −14% to −17% revenue ([8-K](https://www.sec.gov/Archives/edgar/data/1397187/000139718726000149/lulu-20261101xex991.htm)) | `o` (company date), `eA` null | `next` null, no `justReported`, no report card; Read opens "It has beaten the estimate in 4 of its last 4 reports." og: "Beat 4 of its last 4". (`shots/p___t_LULU.png`) |
| **GME** (evening) | diluted EPS **$0.06**, net sales **$746.0M** ([8-K](https://www.sec.gov/Archives/edgar/data/1326380/000132638026000074/a991-fy26q3earningsrelease.htm)) | `o`, `eA` null | `next` null, no `justReported`, no report card; og names no report. |

Yesterday THOR's sheet said the honest thing ("Results were expected before open today. None are in our data yet."). That line only lives on the report day. On the day after, 0141/0144's `latest` path needs Nasdaq's history row, Nasdaq hasn't listed any of the three yet, and the feed's `symbol=` read only returns future dates, so the sheet falls back to the next projection (THO) or to nothing (LULU, GME). The calendar's own Dec 8 row, which the worker already caches, is never consulted.

This breaks "never present a failure as a fact": "$0.78 last quarter" is a false statement about THOR's last quarter, and "beat 4 of its last 4" is said about lululemon the morning after its report. The first-time investor who opens a sheet because the stock dropped is the exact reader this hits, and it happens to every report until Nasdaq catches up (one to three days in peak season).

## What
- For a report ≤ `JUST_DAYS` trading days old that the sheet's history doesn't have yet, read the calendar's cached row for that day (and the company date in `date-overrides.json`) and make it `justReported`:
  - with the calendar's figures when it has them (THO: "Reported Tue, Dec 8 before the open: $0.03 vs $0.17 expected"), through the same pre-report-estimate and settled-figure steps the calendar uses (0087, 0139), so sheet and calendar grade it alike;
  - without figures: "Reported Tue, Dec 8 after the close. The figures aren't in our data yet." No grade, no beat count that skips it.
- While a just-reported report isn't in the history, the Read must not compare the next estimate with "last quarter" from the older history row, and the beat record line must say it doesn't include the Dec 8 report yet (or be left out).
- Share title/description follow the same card (`tickerShareTitle` / description): "THO reported Tue, Dec 8: $0.03 vs $0.17 expected", "LULU reported Tue, Dec 8 after the close".
- Calendar: when the feed's row has `eA` but not `rA` (THO), the sheet and row show revenue as "—", not a guess (already true; keep it).

## Acceptance criteria
- [ ] Live, on the day after a report that Nasdaq hasn't listed: `/api/ticker/THO`-like sheets carry `justReported` with the calendar row's date, session and `eA`/`eE`; LULU/GME-like sheets carry `justReported` with `epsA: null` and a Read line that says the figures aren't in yet.
- [ ] No Read line says "versus $X last quarter" where X is older than a report the calendar shows as done.
- [ ] `og:title` for such a ticker names the just-finished report, never a projection three months out or nothing.
- [ ] Re-checked by the critic on the next three reporters the morning after (e.g. AVGO/ADBE/CHWY on Dec 10, CIEN/COST/BIRK on Dec 11) before Nasdaq lists them.
- [ ] Works at 390×844 and 1440×900: a latest-report card above the fold on `/t/THO`-like sheets.

## Test plan
Worker vitest: a fixture with no Nasdaq row for the report, a `symbol=` read that has only the next quarter, and a cached calendar day 1 trading day old (with `eA`, and without). Assert `justReported`, the Read's first line, the absence of "last quarter" comparisons, and the share title. A frozen-clock e2e on a routed THO-like sheet at 390×844.

## Out of scope
A new data source for actuals. Settling LULU's $1.74 vs an adjusted figure (0058's question).
