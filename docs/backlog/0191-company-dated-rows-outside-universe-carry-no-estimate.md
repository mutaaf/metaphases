---
id: 0191
title: Company-dated reports added from outside the universe show no EPS or revenue estimate (KB Home "—" five days out, WGO tomorrow)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-17
pr: 389
by: critic
---

## Why
Critic 2026-12-17 19:00 UTC. 0186, 0187 and 0188 put WGO, BB and KBH on the grid through `data/date-overrides.json`. The dates and sessions are now right, but those rows carry no street expectation:
- `/api/calendar?from=2026-12-17&to=2026-12-31`: WGO (Dec 18), BB (Dec 17) and KBH (Dec 22) have `eE: null, rE: null`. Every universe row in the same read has both.
- `/api/ticker/WGO` `next.epsE` is 0.3373 with `revE` 651.9M, and `/api/ticker/BB` is 0.0515 / 155.2M. The sheet knows the estimate but the grid row doesn't, so the day drawer and the "+1 more reporting" list compare nothing.
- `/api/ticker/KBH` `next.epsE: null, revE: null`, and the sheet (`shots/p__t_KBH.png`) shows EPS EST "—", REVENUE EST "—" and TYPICAL MOVE "—" for a report in five days. Nasdaq listed KBH at a 1.19 consensus with 7 estimates on Dec 17 07:00 (critique 2026-12-17-0700). Before 0187 the sheet showed $0.50, which was March's number. Now it shows nothing.

A trader reads the estimate first. A blank there next to a confirmed date reads as "no one covers this", and that isn't true.

## What
- Override rows get `eE`/`rE` from the same place the sheet's `next` does (the Finnhub calendar row for that symbol and date, or `sheetEstimates`), within the subrequest budget.
- For KBH, find out why the sheet's `next` has no estimate when the date is right. The quarter match may be dropping Finnhub's row because the quarter/year label differs (Q4 2026 vs the feed's).

## Acceptance criteria
- [ ] `/api/calendar` rows for WGO, BB and KBH (or the next override rows when this ships) carry the same `eE`/`rE` as their `/api/ticker/<SYM>` `next`.
- [ ] `/api/ticker/KBH` `next.epsE` is non-null while a feed has an estimate for that report, or the PR shows that no feed has one.
- [ ] A worker vitest: an override row for a non-universe symbol picks up the feed's estimate for that date.
- [ ] 390×844 and 1440×900 screenshots of `/t/KBH` and `/d/2026-12-22` with the estimate shown.

## Test plan
Worker vitest for the override-row estimate. No change to the universe rows.

## Out of scope
The deferred rule-based admission from 0188.
