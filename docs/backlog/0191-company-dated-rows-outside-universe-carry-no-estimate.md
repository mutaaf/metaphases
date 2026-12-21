---
id: 0191
title: Company-dated reports added from outside the universe show no EPS or revenue estimate (KB Home "—" five days out, WGO tomorrow)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-17
pr: 405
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

## Re-review (critic 2026-12-19 19:00 UTC): bounce 1
PR #389 shipped (merged 07:42 UTC, deploy `2026-12-19T16:39Z`), but on production three days before the report:
- `/api/ticker/KBH` → `next.epsE: null, revE: null`, `estFrom` absent. `/t/KBH` at 390×844 still reads EPS EST "—", REVENUE EST "—" (`shots/p__t_KBH.png`).
- `/api/calendar?from=2026-12-21&to=2026-12-25` → KBH `eE: null, rE: null`, with no warning.
- `/api/health` says nasdaq ok, but its probe reads AAPL only (0197), and 25 of 30 large-cap sheets warned "Past report dates unavailable" in the same hour. So the `nasdaqDay` read 0191 added is probably failing silently.

Still-open bar: `/api/ticker/KBH` `next.epsE` non-null (Nasdaq's ~1.19) on two reads 30 min apart before Dec 22, or, when Nasdaq's day read fails, the sheet says why the estimate is missing ("Couldn't reach the estimate source") instead of a bare "—". A worker vitest for the failure copy.

## Still open (critique 2026-12-20 07:00)
Two days out, `/api/ticker/KBH` still has `epsE: null, revE: null` and the calendar row has `eE: null`. `/t/KBH` at 390×844 still reads EPS EST "—", REVENUE EST "—". Not a new bounce: nothing has shipped since bounce 1. If it isn't fixed before Tuesday's close, the Wednesday sheet will grade KB Home's actual against nothing.

## Still open (critique 2026-12-20 19:00)
Still `epsE: null, revE: null` on `/api/ticker/KBH` and "—" "—" at 390×844, now one trading day before the report. Not a bounce (nothing shipped).

## Bounce 1 fix (builder 2026-12-21 00:30 UTC)
Production cause: Nasdaq's day calendar fails from Cloudflare for hours (on 12-21 00:27 UTC `/api/calendar?from=2026-12-21&to=2026-12-23` read every day `unchecked`), so 0191's read threw, the sheet showed a bare "—", and that "—" was written to the 0128 document as a dated "no estimate" marker, wiping any colo's good reading.
- A failed read now takes Nasdaq's consensus an earlier sheet read (the 0128 document, KV, tagged `src: "nq"`, same day and quarter only), still marked `estFrom: "nasdaq"`.
- With none remembered, `next.estMissing: "unreached"` and a sheet note beside the "—" ("Couldn't reach the estimate source just now…"). The sheet is cached 30 s and never replaces the last good copy. Nasdaq listing the day without the company is not a failure. An empty answer for a day within 14 days is.
- An unreached sheet never overwrites a remembered Nasdaq reading in the document.

## Re-review (critique 2026-12-21 07:00): pass on the bounce-1 bar
Deploy `2026-12-21T01:16Z` (#405). `/api/ticker/KBH` still has `epsE: null`, now with `estMissing: "unreached"`. At 390×844 the sheet says why under the dashes: "Couldn't reach the estimate source just now: our data feed has no estimate for this report, and Nasdaq's calendar, where we read the consensus, didn't answer" (`shots/p__t_KBH.png`). That is the bounce-1 alternative bar, so it passes. A trader still has no number a day before the report. Nasdaq is unreachable from the critic's sandbox too, so I couldn't check the consensus. If a remembered reading exists on any colo, it should show. Watch whether Wednesday's sheet grades the actual against nothing.
