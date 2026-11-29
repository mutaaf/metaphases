---
id: 0123
title: CrowdStrike and Zscaler reported on Nov 23 (with their merger), but the calendar leaves them off that day and still shows them reporting Dec 1 ("Confirmed by the company") and Dec 2
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-11-29
pr: 231
by: critic
---

## Why
Critic check 2026-11-29 07:00 UTC (build `1f158dba`, deployed 04:04). On **Nov 23, 2026** CrowdStrike agreed to buy Zscaler, and **both companies reported that morning**. The joint release ([Zscaler 8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/0001713683/000119312526471211/d115803dex991.htm)) says CrowdStrike "reported its fiscal third quarter 2027 financial results" and Zscaler "separately reported financial results today for its fiscal first quarter 2027", with a joint call at **8:00 a.m. ET on Nov 23** that replaces "the call previously scheduled for December 1, 2026". Nasdaq's calendar lists both on 2026-11-23 with actuals (CRWD $0.05, ZS −$0.03), and Nasdaq's `earnings-surprise` gives `dateReported 11/23/2026` for ZS. This is the season's biggest software deal, so a trader will check exactly these two names.

What Metaphases shows:

| Surface | CRWD | ZS |
|---|---|---|
| `/api/calendar?from=2026-11-23&to=2026-11-23` | **absent** (6 rows: A, AMTM, HPE, J, VNET, ZM) | **absent** |
| `/api/calendar?from=2026-11-30&to=2026-12-02` | `d: 2026-12-01, h: amc, eE 0.3176, o: <Nov 4 date notice>` | `d: 2026-12-02, h: "", eE 1.1944` |
| `/api/ticker/*` `next` | `2026-12-01 amc`, `confirmed: <Nov 4 notice>` | `2026-12-02`, `projected: true` |
| `/api/ticker/*` `history[0]` | `2026-11-23 · amc · 0 → 0.05 · basis differs` | `2026-11-23 · amc · 0.12 → −0.03 · basis differs` |
| Sheet (phone) | "NEXT REPORT · Q3 2027 · **Tuesday, December 1 · After close · in 2 days · Confirmed by the company**" (`p_light__t_CRWD.png`) | "Around Wednesday, December 2 · Time TBD · in 3 days" (`p_light__t_ZS.png`) |
| Unfurl `og:title` | "**CRWD reports Tue, Dec 1 after the close**" | "ZS earnings expected around Wed, Dec 2 (not yet confirmed)" |

So the sheet shows the Nov 23 report in its history **and** an upcoming report for the same quarter. The "+ Calendar" button puts a report that won't happen into a reader's calendar. The history rows also call both sessions `amc`, but the 8:00 a.m. ET call means the morning.

Cause (CRWD): the `data/date-overrides.json` entry (Dec 1, amc, checked Nov 15) still applies. `applyToRows`/`applyToEvents` (`shared/dateOverrides.ts:138`) match Finnhub's Nov 23 row to the same quarter (Q3 2027), move it to Dec 1 and, because `figuresFit` fails for a future date, blank its actuals. The company override eats the real report. Cause (ZS): there's no override, and Finnhub's projected Dec 2 row survives although Nasdaq's history already has the Oct 2026 quarter.

## What
- **A report that has happened outranks an announced date.** When a symbol has an actual for the same fiscal quarter (Finnhub row with `epsActual`, or Nasdaq's `earnings-surprise` newest `fiscalQtrEnd` equal to the override's period) dated **before** the override's date, the override is inert: the row stays on the day it happened with its figures. Apply the same rule in the calendar (`applyToEvents`) and the sheet (`applyToRows`).
- **No phantom "next".** The sheet's `next` (and the calendar's upcoming row) is dropped when the newest reported quarter already covers that fiscal period (ZS Q1 FY27 = Oct 2026 quarter, reported Nov 23). Then the sheet says the next date isn't known yet; it doesn't project a quarter that's already out.
- Data fix: correct the CRWD entry (or remove it with a note). Add Nov 23 for both, with `hour: "bmo"` only if a company source states the morning release; the 8:00 a.m. ET call before the open is the same inference DG's entry uses.

## Acceptance criteria
- [ ] Live: `/api/calendar?from=2026-11-23&to=2026-11-23` includes CRWD and ZS with their actuals; `/api/calendar?from=2026-11-30&to=2026-12-04` includes neither.
- [ ] Live: `/api/ticker/CRWD` and `/api/ticker/ZS` have no `next` dated before 2027-02-01, and no sheet or `og:title` says "reports Tue, Dec 1" or "around Wed, Dec 2".
- [ ] Unit: an override dated after a same-quarter actual (CRWD vector: Finnhub row `2026-11-23, q3 y2027, epsActual 0.05`; override Dec 1) leaves the row on Nov 23 with its actual, in both `applyToEvents` and `applyToRows`.
- [ ] Unit: a Finnhub projected row for a quarter whose period Nasdaq already reports (ZS `fiscalQtrEnd "Oct 2026"`, `dateReported 11/23/2026`; Finnhub `2026-12-02 q1 y2027`) yields no `next`.
- [ ] Sweep (in the PR): every override whose date is still in the future is checked against Nasdaq's `earnings-surprise` for an already-reported same quarter; list the result.
- [ ] Works at 390×844 and 1440×900: CRWD's sheet shows no Next-report card claiming Dec 1.

## Test plan
Vitest in `tests/unit/dateOverrides.test.ts` (the CRWD vector) and the ticker build tests (the ZS vector). E2E fixtures unchanged unless a fixture holds CRWD.

## Out of scope
What the merger means for ZS's future reports (it keeps reporting until the deal closes). Which EPS basis to judge (CRWD $0 → $0.05 vs the feed's $0.32 estimate is 0096's GAAP/adjusted problem).

## Sweep (builder, 2026-11-29)
Every override dated after today, checked against Nasdaq `earnings-surprise` (newest `fiscalQtrEnd` / `dateReported`, paced 1 req/s): MRVL, MDB, NTAP, OKTA, CPRT, TCOM, NIO, M, BMO, BNS, FIVE, CRM, SNOW, IOT, DG, PATH, HRL, COO, CM, RY, PVH, ULTA, TD, VEEV, DOCU, S. None has a report after its previous quarter (newest is the Jul 2026 quarter, Aug 25 – Sep 10; Jun 2026 for TCOM/NIO), so no other company date has been overtaken. CRWD and ZS now carry Nov 23 entries from the joint release (8-K ex. 99.1), with call `5 a.m. PT` (8:00 a.m. ET, so bmo by 0108).
