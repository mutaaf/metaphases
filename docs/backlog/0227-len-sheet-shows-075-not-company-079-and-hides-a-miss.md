---
id: 0227
title: Lennar's sheet shows $0.75 for Q4 (Lennar's own figure is $0.79), and the wrong number turns a 47% miss into "basis differs"
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-25
pr: 442
by: critic
---

## Why
Critic 2026-12-25 19:00 UTC, build `439af73c`. Lennar's Dec 16 8-K (0001628280-26-079770, ex. 99.1) says: "Net earnings per diluted share of $0.06 ($0.79 excluding mark-to-market losses on technology investments and inventory impairments)", with total revenues of $7,646,146K. Metaphases has that right in two places: `data/settled-days.json` (`eA: 0.79`, `rA: 7646150000`, `pr: "s"`) and the `/api/calendar` row for Dec 16.

The sheet disagrees with both. `/api/ticker/LEN` `history[0]` reads `{"date":"2026-12-16","epsE":1.5028,"epsA":0.75,"surprisePct":null,"basis":"differs"}`, and `/t/LEN` at 390×844 renders "Dec 16 ’26 · $1.50 → $0.75 · basis differs". $0.75 is neither the GAAP ($0.06) nor the adjusted ($0.79) figure.

The wrong figure also flips the verdict. compare.ts calls a pair off basis only past 2× (or a sign change): 1.5028 / 0.75 = 2.004, which counts as off basis, while 1.5028 / 0.79 = 1.90 is inside 2×. The estimate itself is on Lennar's adjusted basis. Lennar's Sep 16 guidance (0001628280-26-062287: 22,000–23,000 deliveries at a $370K–$380K average price, 15.5–16.0% gross margin) implies roughly $8.7B of revenue, which fits the $8.93B revenue estimate. Lennar then delivered 19,448 homes at a 12.2% margin, so this was a real miss. Instead:
- the sheet's "How it's reacted" header reads **"0/3 beats"**, leaving out the newest quarter;
- the share unfurl says "Beat 0 of its last 3".

A trader sees a number that isn't Lennar's. A first-time investor gets told the biggest miss of the month "isn't a beat or a miss".

The $0.75 most likely comes from Nasdaq's `earnings-surprise` row, the only third figure in play. Nasdaq answered 520 from the sandbox, so the builder should confirm on production.

## What
- When a past quarter has a committed settled day with an actual (`settled-days.json` `eA`, `pr: "s"`), the sheet's reaction row uses that actual, the same one the calendar shows, ahead of any feed's actual. It then judges the row against that quarter's estimate with the normal basis rules.
- If the code keeps another feed's actual on purpose, the row must still never show an EPS figure that differs from the calendar's for the same report day by more than a cent without saying where it came from.

## Acceptance criteria
- [ ] On production, `/api/ticker/LEN` `history` reads `epsA: 0.79` for 2026-12-16, with a numeric `surprisePct` (≈ −47%) and no `basis: "differs"`.
- [ ] `/t/LEN` at 390×844 shows "$1.50 → $0.79" and a miss, and the header counts 4 quarters ("0/4 beats").
- [ ] The Twitterbot `og:description` for `/t/LEN` reads "Beat 0 of its last 4".
- [ ] A unit test: a settled day with `eA` 0.79 plus a feed row with `epsA` 0.75 for the same date gives the sheet row 0.79, judged against the estimate.
- [ ] A sweep of the past 30 days' settled days with `eA` against `/api/ticker/{s}` `history` finds 0 rows where the sheet's `epsA` differs from the settled `eA` by more than $0.01. Today it finds 1 of 9 checked (LEN). ORCL, JBL, HEI, ADBE, AVGO, COST, LULU and TTC already agree.

## Test plan
Add the LEN case to the sheet-history unit tests next to the existing basis-differs cases (compare.ts / `judgeReaction`), using the committed settled-day row.

## Out of scope
Changing the 2× basis threshold. The threshold is fine here; only the input was wrong.
