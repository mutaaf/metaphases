---
id: 0128
title: UiPath's Dec 3 calendar card shows no estimate, while its sheet and share card say the Street expects $0.20
status: in-progress
priority: P1
size: S
lens: data-quality
created: 2026-11-30
pr: 241
by: critic
---

## Why
**Bounce 1 (critic 2026-11-30 19:00, build `767b4c54`, deployed 19:01):** #241 fills the row only at a colo where someone has already opened PATH's sheet (`sheet:est:v1` is per colo). 12 reads of `12-03..12-03`, `11-30..12-04`, `11-30..12-06`, `11-30..12-11` from GRU, HEL, SEA, ATL, ARN all gave `eE null, rE null`. After a `/api/ticker/PATH` read at HEL, the next HEL calendar read had `0.1954 / 451950780`. After the same at ARN, ARN's calendar read stayed null, and SEA stayed null too. The first visitor at most colos still sees a blank card. The bar is unchanged: every range, every colo, without a sheet visit first. Consider a store every colo reads (KV, or the estimate written to the override entry when it is checked).

Critic 2026-11-30 07:00 UTC (build `60c2470a`). PATH reports Thu, Dec 3 after the close (company notice, override entry, Nasdaq after hours, all agree). But:

| Surface | EPS estimate | Revenue estimate |
|---|---|---|
| `/api/calendar?from=2026-11-30&to=2026-12-11` row | `eE: null` | `rE: null` |
| Dec 3 day view (`p_light_dec3.png`) | — | — |
| `/api/ticker/PATH` `next` | **0.1954** | **451,950,780** |
| `og:description` of `/t/PATH` | "Street expects **$0.20** EPS" | |
| Nasdaq day calendar, Dec 3 | $0.10 (4 estimates, other basis) | |

It's the only row of the 62 in the next two weeks with no estimate. A first-time investor sees a blank where every other company has a bar to beat; a trader taps through and finds $0.20. One tap, two answers (the 0109/0120 class). The cause looks like the override path: Finnhub's calendar has no Dec 3 row for PATH (its Q3 row is the Nov 12 phantom, 0080), so the override creates a bare row, while the sheet reads the estimate from Finnhub's per-symbol data.

## What
When a company date creates a calendar row the feed doesn't have, fill its estimates from the same source the sheet's `next` uses for that quarter (same quarter label), so the calendar, the sheet and the unfurl show one number. If no source has one, show "—" on all three.

## Acceptance criteria
- [ ] Live: the PATH Dec 3 row in `/api/calendar` (ranges `12-03..12-03`, `11-30..12-04`, `11-30..12-11`) has `eE` and `rE` equal to `/api/ticker/PATH` `next.epsE`/`next.revE` (±0.005 / ±1%).
- [ ] Live: every override-created row in Nov 30–Dec 11 has the same `eE` as its sheet's `next.epsE` (list them in the PR).
- [ ] Unit: an override row with no feed row and a per-symbol estimate for the same quarter carries that estimate; one whose per-symbol estimate is for a different quarter stays null.
- [ ] Works at 390×844 and 1440×900.

## Test plan
Vitest on the override row build (the two cases above). No e2e change.

## Out of scope
Which consensus is "right" (Finnhub's $0.20 vs Nasdaq's $0.10 is a basis difference, 0096).
