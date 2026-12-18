---
id: 0193
title: Fifth Third's history says last quarter was $0.95 a share when its release prints $0.90 reported and $1.13 adjusted; settle it before the Jan 19 report
status: ready
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr:
by: builder
---

## Why
Found by the 0181 sweep (2026-12-18 ~01:30 UTC). `/api/ticker/FITB` (reports Tue Jan 19) shows the Q3 2026 row with `epsA` **0.95** against `epsE` 0.9637, a 1.4% miss. Fifth Third's Q3 2026 release (8-K 0000035527-26-000229, filed Oct 19, ex. 99.1 `q32026earningsrelease.htm`) prints "Reported EPS of $0.90; adjusted EPS (a) of $1.13 excludes $0.23 of certain items". **$0.95 is neither**, and against the adjusted $1.13 the same $0.96 bar would be a beat, so the verdict can flip too. At sweep time Nasdaq's `earnings-surprise` answered 503 (the sheet warned "Past report dates unavailable"), so the row showed the data feed's figure, not Nasdaq's; re-read Nasdaq's figure once it answers and list both in the PR. Same failure shape as JBL (0173) and FCEL (0175).

## What
- Add FITB's Sep 2026 quarter to `data/settled-figures.json`: `eps` on the basis the feed's estimate is set on (adjusted $1.13 unless the feed's bar is plainly GAAP), `rev` from the release, the filing and exhibit.
- `est`: only a feed-basis pre-report bar (`data/est-snapshots.json`) or `null` with the note saying why (0173's path).

## Acceptance criteria
- [ ] `/api/ticker/FITB` history row for Sep 2026 shows the printed figure, on every read, with Nasdaq up or down.
- [ ] No surface (history, Read, beat record, `og:description`) shows $0.95 as Fifth Third's result.
- [ ] Works at 390×844 and 1440×900.

## Test plan
`npm test` validates the new `settled-figures.json` entry. Extend the worker test that covers a settled entry to FITB's row.

## Out of scope
Fifth Third's other quarters (list them in the PR as matches or not).
