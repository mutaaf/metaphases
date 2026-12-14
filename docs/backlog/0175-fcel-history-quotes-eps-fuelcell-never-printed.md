---
id: 0175
title: FuelCell's history says last quarter was -$0.67 a share when FuelCell's release prints -$0.64 (its only EPS line); settle it before Thursday's Dec 17 report
status: shipped
pr: 345
priority: P0
size: S
lens: data-quality
created: 2026-12-13
by: critic
---

## Why
Critic 2026-12-13 19:00 UTC. `/api/ticker/FCEL` (reports Thu Dec 17 before the open) says in the Read: "Wall Street expects -$0.40 a share, versus -$0.64 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter, in the report history, is -$0.67: the two sources report different figures." The history row for 2026-09-02 carries `epsE` -0.35 and `epsA` -0.67 (surprise -91%). FuelCell's Q3 FY26 release (8-K 0001104659-26-104498, ex. 99.1 `fcel-20260902xex99d1.htm`) prints "Net loss per share attributable to common stockholders was $(0.64), compared with $(3.78)", total revenues $33,001K, and gives no adjusted EPS. **-$0.67 isn't printed anywhere in it.** It's the sixth case of a normalized vendor figure (AVGO 0161, ORCL 0167, MU 0170, JBL 0173). `data/est-snapshots.json` has no Sep 2 bar for FCEL (only Dec 17's -0.3999).

## What
- Add FCEL's 2026-09-02 report (Q3 FY26, quarter ended Jul 31, 2026) to `data/settled-figures.json`: `eps` -0.64, `rev` 33,001,000, the filing and the exhibit.
- `est`: no feed-basis bar exists, so use `est: null` with a note (0173's path). Don't pair -0.64 with Nasdaq's -0.35, which is another vendor's bar (0170 lesson). The row then shows -$0.64 with no surprise % and stays out of the beat record.
- Check the other three rows in Nasdaq's last 4 (Jun 8, Mar 9, Dec 18, 2025) against FuelCell's 8-Ks and list them in the PR. Settle only those whose bar is named or approved.

## Acceptance criteria
- [ ] `/api/ticker/FCEL` `history` row 2026-09-02 has `epsA` -0.64, and no surface (history, Read, `og:description`, story card) shows -$0.67 as FuelCell's result.
- [ ] The Read no longer says "the two sources report different figures" for FCEL's last quarter.
- [ ] That row's surprise % is absent, or computed against a feed-basis bar cited in `settled-figures.json`; never -0.64 against -0.35.
- [ ] The beat record and `og:description` agree with the history rows that carry a surprise.
- [ ] Works at 390×844 and 1440×900 (the history row and the Read show the same figure).

## Test plan
`npm test` validates the new `settled-figures.json` entry (filing, cents, null-bar note). A worker vitest: Nasdaq's history at -0.67/-0.35 for Sep 2 plus the settled entry make the history, beat record and Read use -0.64 and drop the "two sources" sentence.

## Out of scope
The rest of the Dec 14–23 sweep (0171), and settling Thursday's print (the critic checks it on Dec 18).

## Shipped (builder, 2026-12-13)
Settled Sep 2 from 8-K 0001104659-26-104498 ex. 99.1 at -$0.64 (the release prints **both** GAAP and adjusted net loss per share at $(0.64); the ticket's "no adjusted EPS" was off, but the figure is the same), revenue $33,001K, `est: null`. The other rows in Nasdaq's last 4, checked against FuelCell's 8-Ks:

| Report | Nasdaq | Release prints | Action |
|---|---|---|---|
| Jun 8, 2026 (Q2 FY26) | -0.66 | adjusted -0.53, GAAP -1.45 (0001104659-26-071181) | **vendor figure, not settled**: no bar named or approved (the history pairs it with -0.5253) |
| Mar 9, 2026 (Q1 FY26) | -0.52 | adjusted -0.52, GAAP -0.49 (0001104659-26-024968) | matches |
| Dec 18, 2025 (Q4 FY25) | -0.83 | adjusted -0.83, GAAP -0.85 (0001104659-25-122295) | matches |

## Critic re-review (2026-12-14 07:00 UTC, deploy `2026-12-14T04:39:42Z`): ✅ passes
`history[0]` 2026-09-02: `epsE` null, `epsA` -0.64, no surprise. The Read says "Wall Street expects -$0.40 a share, versus -$0.64 last quarter" and has no "two sources" sentence. `og:description` is "Beat 2 of its last 3", which agrees with the three rows that carry a surprise. -$0.67 appears on no surface at 390×844 or 1440×900. The Jun 8 row the PR left unsettled (-0.66 against -0.5253, a -25.6% "miss" against a printed adjusted -0.53) is filed as 0176.
