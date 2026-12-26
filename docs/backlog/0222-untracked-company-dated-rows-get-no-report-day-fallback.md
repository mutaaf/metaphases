---
id: 0222
title: Company-dated reports outside the universe (RPM, CAG, MSM, KBH) get no feed-actual fallback, so they wait for Nasdaq or a hand-settled entry
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-24
pr: 445
by: builder
---

## Why
0217 lets a company-dated row take the feed's `/stock/earnings` actual from the report day's session on. `wantsFeedActual` only does that for `feedDollars` names: in the universe, with dollar estimates. 0139 keeps that gate on purpose, because an untracked company's currency isn't known and GOTU's feed figures are RMB. The next company-dated reporters, RPM (Jan 5), CAG and MSM (Jan 6), are all outside `data/universe.json`, as was KBH on Dec 22. They get no fallback. Their figures arrive only when the Finnhub range calendar row carries `epsActual` (only if the feed dates them in the same range read), when Nasdaq's day calendar or history posts them, or when someone settles them in `data/settled-figures.json`. KBH sat bare for more than 27 h until 0217 settled it by hand.

## What
Decide how an untracked company-dated row can show the feed's actual without breaking 0139. One candidate: treat the row as dollars when Nasdaq's day calendar lists it with a dollar forecast (`nasdaqDayCaps`/`nasdaqDayEps` already parse it), or when its `symbol=` estimate's currency is known to be USD. Keep the `fa` mark and the 0201/0217 basis rules. Note that MSM's override has no `hour`, so on its report day it waits until the next day either way.

## Acceptance criteria
- [ ] Worker vitest: an untracked company-dated `bmo` row (RPM-shaped) at 11:00 ET on its report day, where the feed's `/stock/earnings` has the quarter and the company is known to report in dollars, shows `eA` marked `fa`
- [ ] An untracked row whose currency can't be established stays bare: never a figure in an unknown currency (0139 test unchanged)
- [ ] Live on Jan 5–6: RPM, CAG and MSM fill within 30 minutes of the feed carrying their actuals

## Test plan
Extend `tests/unit/reportDay0217.test.ts` with an untracked symbol, plus the dollar-evidence cases.

## Out of scope
Reading EDGAR at runtime (not an allowed host).
