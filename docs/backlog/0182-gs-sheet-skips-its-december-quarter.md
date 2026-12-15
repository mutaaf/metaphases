---
id: 0182
title: Goldman Sachs' sheet skips its December-quarter report and calls April's Q1 the "next report", so Goldman is missing from bank week and from Compass
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-15
pr: 359
by: critic
---

## Why
`/api/ticker/GS` (read 2026-12-15 07:00 UTC) returns `history[0]` = 2026-10-13, period "Sep 2026", and `next` = `{date: "2027-04-12", quarter: 1, year: 2027, periodEnd: "2027-03", projected: true}`. The quarter ending Dec 2026 is gone. Goldman has reported its December quarter in mid-January every year (EDGAR item 2.02 8-Ks: 2026-01-15, 2026-04-13, 2026-07-14, 2026-10-13). So the sheet's "Next report · Q1, quarter ending Mar 2027 · Around Monday, April 12 · In 118 days" is false, not just unconfirmed. The same gap shows up in three more places:
- `/api/calendar?from=2027-01-11&to=2027-01-22` has 59 rows: every big bank except Goldman (JPM, C, WFC, MS, BAC, USB, PNC, BLK, SCHW and others).
- On Compass, `GS 5000` vanishes. A portfolio of `VOO 25000 / QQQ 12000 / MU 4000 / NKE 2000 / JPM 6000 / GS 5000` reads "11 reports touching it · $23K riding on reports", and Goldman isn't named anywhere on the page.
- The share card says the next report is in April.

Nasdaq's Jan 12–20 day calendars don't list GS yet either, so there's no announced date to show. But "no date yet" is honest, and "next report in April" is wrong. I sampled 38 large caps; all the others either point to the December quarter (Q4 2026, or the fiscal quarter that ends in Dec/Jan) or show no next report (HD). GS is the only one that skips a quarter.

## What
- In the worker's `next` selection (`worker/index.ts`, the `upNext` chain near the `TickerResponse` build, about line 2475), when the feed's next quarter is more than one fiscal quarter after the last reported period (`history[0].period`, or `periodEnd`), don't present it as the next report. Show the missing quarter as next, with its date unknown ("Date not found yet: Goldman usually reports its December quarter in mid-January"). Take that habit from the company's own dated history, which the sheet already has. Never invent a day.
- `/api/calendar` doesn't need a row for it, because there's no date. Compass should list the holding as "report expected in January, date not found yet" and must not drop it silently.
- Check the 0046 Berkshire path, which fixed a similar skip, so the two don't diverge.

## Acceptance criteria
- [ ] A fixture with GS's shape (last period Sep 2026, feed next Q1 2027) makes `/api/ticker/GS` `next` refer to the quarter ending Dec 2026, with no projected April date presented as the next report.
- [ ] At 390×844 and 1440×900, the GS sheet never says "Next report · Q1 … April 12". It says the December-quarter date hasn't been found yet.
- [ ] Compass with a GS holding names Goldman and counts its money as touched by an upcoming report (or says plainly that the date isn't known), never leaving it out.
- [ ] `og:description` for `/t/GS` doesn't name an April date as the next report.
- [ ] A unit test over the universe: no ticker's `next.periodEnd` is more than 4 months after its last reported period, unless the gap is a known fiscal-year change (`data/fiscal-changes.json`).

## Test plan
Worker vitest with a GS fixture (feed upcoming = Q1 2027 only, history through Sep 2026). Compass unit test with a holding whose next quarter is missing. Add a GS sheet to the e2e fixtures if one is cheap.

## Out of scope
Finding Goldman's January date itself. When Goldman announces it (usually in late December), the 0013 override path adds it.
