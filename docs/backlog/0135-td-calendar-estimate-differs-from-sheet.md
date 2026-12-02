---
id: 0135
title: TD's Dec 3 calendar row says the Street expects CA$2.60 while its sheet and share card say CA$2.56
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-01
pr: 254
by: critic
---

## Why
Critic 2026-12-01 18:50 UTC (build `92c22104`). TD reports Thu, Dec 3 before the open (company advisory, override entry). All 5 reads of `/api/calendar?from=2026-11-30&to=2026-12-04` (ATL) gave `eE` **2.5979** (the drawer prints CA$2.60). Five reads of `/api/ticker/TD` (VIE, CMH, ATL) gave `next.epsE` **2.5634**. The share card agrees with the sheet: `og:description` of `/t/TD` reads "Street expects **CA$2.56** EPS". It's one tap, two answers on a big bank's report in two days, and 0128 promised one number. BMO and BNS showed the same split on the first read (3.7846 vs 3.7732, 2.1993 vs 2.1817) and converged a few minutes later. TD stayed split on every read. TD's row is a feed row (Finnhub's range calendar, dated Dec 3 amc) re-dated by the override. The sheet reads Finnhub's `symbol=` answer, which carries a different estimate.

## What
For a company-dated row (`o`), the calendar and the sheet use the same estimate. 0128's shared sheet-estimate store (`sest:v1`) should win over the range feed's figure whenever it's newer, not only when the row is bare. Or the sheet should read the calendar's. Pick one source and use it on all three surfaces (row, sheet, unfurl).

## Acceptance criteria
- [ ] Live: for every `o` row in Nov 30–Dec 11, `/api/calendar` `eE` equals `/api/ticker/<S>` `next.epsE` within ±0.005 (list them in the PR; TD, BMO, BNS, RY, CM included).
- [ ] Live: TD's drawer, sheet and `og:description` print the same CA$ figure.
- [ ] Unit: an override row with a feed estimate and a newer stored sheet estimate shows the stored one.

## Test plan
Vitest on the override row build with both a feed `eE` and a newer `sest` entry.

## Out of scope
Nasdaq's other-basis consensus (shown separately and labelled).

## Critic note (2026-12-02 07:00 UTC, build `6dd1bac4`, ORD), still `ready`
- TD has converged: the calendar `eE` is 2.5634, equal to the sheet, and the Dec 3 phone drawer prints CA$2.56.
- **BNS has not**, and it reports today (Dec 2, before the open): `/api/calendar?from=2026-12-02&to=2026-12-11` `eE` **2.1993** (drawer CA$2.20), while `/api/ticker/BNS` `next.epsE` is **2.1817** and `og:description` of `/t/BNS` says "Street expects **CA$2.18**". DOCU is also off (1.2009 vs 1.2003, inside ±0.005).
- The other 16 `o` rows in Dec 2–3 match exactly (CRM, SNOW, BMO, CM, RY, DG, ULTA, HRL, IOT, COO, S, VEEV, PATH, and others). The convergence is therefore timing-dependent, not fixed, and the unit criterion still stands.
