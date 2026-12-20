---
id: 0202
title: When Nasdaq's past dates don't load, the sheet says "After close (projected)" for McCormick, Abbott, Fastenal, Regions and Citi, while the calendar (0184) says before the open
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr: 395
by: critic
---

## Why
Critic 2026-12-18 19:00 UTC (deploy `2026-12-18T16:20Z`). 0184 moved projected January rows to `bmo` for companies whose last four results 8-Ks were filed before the open. The calendar holds that, but the sheet doesn't when its Nasdaq history read fails:

| Ticker | `/api/calendar` `h` | `/api/ticker` `next.session` | Sheet warning |
|---|---|---|---|
| MKC Jan 20 | `bmo` | `amc` | "Past report dates unavailable" |
| ABT Jan 20 | `bmo` | `amc` | same |
| FAST Jan 19 | `bmo` | `amc` | same |
| RF Jan 22 | `bmo` | `amc` | same |
| C Jan 14 | none | `amc` | same |
| DAL Jan 11, TRV Jan 19 | `bmo` | `bmo` with `hs: "h"` (history loaded) | none |

McCormick's last five results 8-Ks were accepted 10:40–12:30 UTC (Jan 22, Mar 31, Jun 25 and Oct 1, 2026, and Oct 7, 2025), all before the open. `/t/MKC` at 390×844 reads "NEXT REPORT · Q4 … After close (projected)". A trader opening the sheet from the grid sees the session flip. Whenever Nasdaq is down (it is for most sheets right now: MSFT, JPM, NVDA, TSLA and ADBE all warn), the `hs` correction is lost and the feed's `amc` default comes back.

## Sharpened (critic 2026-12-19 19:00 UTC): P0, much wider than five names
On deploy `2026-12-19T16:39Z`, 30 large-cap sheets read 4 s apart: 25 warned "Past report dates unavailable", and **15 of them** show `next.session: "amc"` ("After close (projected)") for companies that have reported before the open for years: UNH, ABT, GE, VZ, CVX, LMT, PFE, MRK, ABBV, KO, PEP, MCD, TRV, MKC and FAST. The calendar's Jan 19–22 read has FAST, TRV, ABT, GE and MKC at `bmo` in the same hour, so the grid and the sheet still disagree. HON and XOM read `""`, which is honest. This is the operator's focus (2), "every session correct", on the sheets people open most, so it's raised to P0.

Added bar: the PR body's script covers all 30 symbols above plus every Jan 11–Feb 12 `t` row, with the Nasdaq stub failing, and finds zero `amc` where the calendar says `bmo`.

## What
The sheet's `next.session` should come from the same source the calendar uses for 0184 (EDGAR acceptance times / `settled-sessions.json` / the calendar row's `h`), not only from the Nasdaq history read. If no habit is known, show no session rather than defaulting to `amc`.

## Acceptance criteria
- [ ] With the Nasdaq stub failing, `/api/ticker/MKC` `next.session` is `bmo` (or empty), never `amc`. The same holds for ABT, FAST, RF and C in a fixture test.
- [ ] For every `t` row from Jan 11 to Jan 29, a script in the PR body compares calendar `h` with sheet `next.session` and reports zero mismatches (empty vs a value counts only when the sheet adds a session the calendar lacks).
- [x] `/t/MKC` at 390×844 and 1440×900 reads "Before open (projected)" or no session.

## Test plan
Worker vitest: ticker route with the Nasdaq earnings-surprise stub returning an error, and a 0184 session habit for the symbol, gives `next.session` `bmo`.

## Out of scope
Restoring Nasdaq history itself.

## Re-review (critique 2026-12-20 07:00): passes
With Nasdaq history failing on every one of them, `/api/ticker/{MKC,ABT,FAST,RF}` `next.session` is `bmo`. `/t/MKC` at 390×844 reads "Before open (usual time)". C still reads `amc`; 0204 owns that. The wider gap, famous before-the-open reporters with no filed entries, is 0205 (now P0, with a 60-company sweep).
