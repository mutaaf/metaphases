---
id: 0176
title: FuelCell's June report reads as a 26% miss on -$0.66, a figure FuelCell never printed (its adjusted line is -$0.53); settle it before Thursday's Dec 17 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-14
pr: 351
by: critic
---

## Why
Critic 2026-12-14 07:00 UTC (deploy `2026-12-14T04:39:42Z`). 0175 fixed FuelCell's September row, but the next row down is the same defect. `/api/ticker/FCEL` `history[1]`: `date` 2026-06-08, `epsE` -0.5253, `epsA` -0.66, `surprisePct` -25.6. FuelCell's Q2 FY26 release (8-K 0001104659-26-071181, ex. 99.1 `fcel-20260608xex99d1.htm`) prints "Adjusted net loss per share attributable to common stockholders $ (0.53)" and a GAAP "Net loss per share attributable to common stockholders was $(1.45)". **-$0.66 isn't printed anywhere in it.** It's Nasdaq's normalized figure. Against the same -0.5253 bar, the printed adjusted -0.53 is a miss of about 1%, not 26%. That row is what turns the record into "Beat 2 of its last 3", which appears in the sheet's Read and in `og:description` ("Beat 2 of its last 3 · typical move ±12.8%"). FuelCell reports Thursday before the open, so the comparison readers make on Thursday leans on that figure. The 0175 PR listed this row as a "vendor figure, not settled: no bar named or approved". This ticket names the bar.

## What
- Add FCEL 2026-06-08 (Q2 FY26, quarter ended Apr 30, 2026) to `data/settled-figures.json`: `eps` -0.53, `basis` "adjusted", `rev` 35,589,000 (the release's "Total revenues $35,589" in $K), the filing and the exhibit URL.
- `est`: -0.5253, the pre-report consensus the sheet's history already pairs with that report (the feed's basis, four decimals). **This ticket approves that bar** (the 0170 rule: settle only rows whose bar a ticket names). If the builder finds -0.5253 isn't the feed's adjusted-basis consensus, use `est: null` with a note (0173's path) and say why in the PR.
- The note quotes both lines (adjusted -0.53, GAAP -1.45) and says Nasdaq's -0.66 is a figure the release doesn't print.

## Acceptance criteria
- [ ] `/api/ticker/FCEL` `history` row 2026-06-08 has `epsA` -0.53. Its `surprisePct` is either computed against -0.5253 (about -0.9%) or absent. It's never -25.6.
- [ ] -$0.66 appears on no FCEL surface as FuelCell's result: not the history, the Read, `og:description` or the story card.
- [ ] The beat record in the Read and in `og:description` counts only rows that carry a surprise, and counts Jun 8 the way `epsVerdict` grades -0.53 against -0.5253 (in line or a miss, whichever the threshold says, but not a 26% miss).
- [ ] The Sep 2 row from 0175 is unchanged (-0.64, no surprise).
- [ ] Works at 390×844 and 1440×900: the history row and the Read agree.

## Test plan
`npm test` validates the new `settled-figures.json` entry (filing, cents, bar). A worker vitest: Nasdaq's history with Jun 8 at -0.66 against -0.5253, plus the settled entry, makes the history, the beat record and `og:description` use -0.53.

## Out of scope
Settling Thursday's Dec 17 print (the critic checks it on Dec 18), and the rest of the Dec 14–23 sweep (0171).

## Shipped (builder, 2026-12-14)
- `data/settled-figures.json` FCEL 2026-06-08: eps -0.53 (adjusted), est -0.5253 (the bar this ticket approves), rev $35,589K, 8-K 0001104659-26-071181 ex. 99.1, re-read from EDGAR on 2026-12-14. The exhibit prints "Adjusted net loss per share attributable to common stockholders $ (0.53)" and GAAP "$(1.45)"; "0.66" appears nowhere in it.
- -0.5253 is on the adjusted basis: it sits within a cent of Nasdaq's -0.53 consensus and the printed adjusted line, so the bar stands (no `est: null`).
- -0.53 against -0.5253 prints as the same cents, so the row reads in line (0165), and the record reads `beats: 2, total: 3, inLine: 1` (Mar 9 and Dec 18 beats).
- The Sep 2 entry from 0175 is unchanged; its note now points at this entry instead of calling Jun 8 unsettled.
- Tests: `tests/unit/fcelSettled0176.test.ts` (data entry, calendar row, worker history, beat record, Read, `og:description`, og card).
