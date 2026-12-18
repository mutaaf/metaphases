---
id: 0193
title: Fifth Third's history says last quarter was $0.95 a share when its release prints $0.90 reported and $1.13 adjusted; settle it before the Jan 19 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr: 381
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

## Shipped (builder, 2026-12-18)
- `data/settled-figures.json` FITB 2026-10-19 (Q3 2026): eps 1.13 (adjusted), `est: null`, rev $3,284M ("Total revenue (FTE)", the same figure the feed carries), 8-K 0000035527-26-000229 ex. 99.1 `q32026earningsrelease.htm`, read from EDGAR on 2026-12-18 UTC (stamped `checked` 2026-12-17, New York's date). The exhibit prints "Reported EPS of $0.90; adjusted EPS (a) of $1.13 excludes $0.23 of certain items"; $0.95 is neither.
- Basis: adjusted. The feed's $1.24 Q4 consensus sits by the adjusted run-rate ($1.02, $1.13), not the reported one ($0.83, $0.90).
- Bar: none. `data/est-snapshots.json` has no FITB row, and against $1.13 the feed's $0.9637 would turn a 1.4% miss into a 17% beat, so the row shows $1.13 with no surprise and leaves the beat record (0173's path).
- Nasdaq's figure: not readable from the sandbox (api.nasdaq.com unreachable) and production's sheet still warned "Past report dates unavailable" at 03:25 UTC, so only the feed's $0.95 is confirmed. The entry matches either path: by quarter label with Nasdaq down, by report day with Nasdaq up (both tested).
- Other quarters (out of scope, all vendor figures): Q2 2026 feed $0.85 (release: reported $0.83, adjusted $1.02), Q1 2026 $0.84 (reported $0.15 plus a $0.68 net negative impact, about $0.83, derived, not printed), Q4 2025 $1.10 (reported $1.04 plus $0.04, about $1.08, derived, not printed). None matches a printed figure.
- Tests: `tests/unit/fitbSettled0193.test.ts` (entry, calendar row, worker history with Nasdaq down and up, Read, beat record, `og:description`).
