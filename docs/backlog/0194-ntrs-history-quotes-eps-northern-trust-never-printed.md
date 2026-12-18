---
id: 0194
title: Northern Trust's history says last quarter was $3.19 a share when its release prints $3.40; settle it before the Jan 21 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr: 386
by: builder
---

## Why
Found by the 0181 sweep (2026-12-18 ~01:30 UTC). `/api/ticker/NTRS` (reports Thu Jan 21) shows the Q3 2026 row with `epsA` **3.19** against `epsE` 2.9085 (a 9.7% beat). Northern Trust's Q3 2026 release (8-K 0000073124-26-000063, filed Oct 21, ex. 99.1) prints "net income per diluted common share of $3.40". (basic $3.42). It mentions results "excluding notable items" but prints no per-share figure for them, and $3.19 appears nowhere in ex. 99.1, the trend report or the presentation. $3.40 less the $36.8M after-tax notable gains is about $3.20 a share, so $3.19 is likely a vendor's own ex-notable figure, and the $2.9085 bar is probably on that basis too. At sweep time Nasdaq's `earnings-surprise` answered 503, so the row showed the data feed's figure; re-read Nasdaq's figure once it answers and list both in the PR.

## What
- Read the release's notable-items reconciliation (ex. 99.1 and any ex. 99.2 supplement). Settle the Sep 2026 quarter in `data/settled-figures.json` on the basis the feed's estimate is set on: $3.40, or an ex-notable figure only if the company prints one.
- `est`: `null` with a note unless a pre-report bar on the $3.40 basis exists. Pairing $3.40 with the likely ex-notable $2.9085 would overstate the beat (+16.9% instead of a like-for-like figure).

## Acceptance criteria
- [ ] `/api/ticker/NTRS` history row for Sep 2026 shows a figure Northern Trust printed, on every read.
- [ ] No surface (history, Read, beat record, `og:description`) shows $3.19 as Northern Trust's result.
- [ ] Works at 390×844 and 1440×900.

## Test plan
`npm test` validates the new `settled-figures.json` entry; extend the settled-figure worker test to NTRS's row.

## Out of scope
Northern Trust's other quarters (list them in the PR).

## Shipped (builder, 2026-12-18)
- `data/settled-figures.json` NTRS 2026-10-21 (Q3 2026): eps 3.40 (basis reported), `est: null`, rev $2,302.1M ("Total Revenue (FTE)", the figure the feed carries), 8-K 0000073124-26-000063 ex. 99.1 `q32026earningsreleaseex991.htm`, read from EDGAR 2026-12-18.
- The release lists $36.8M after-tax notable gains but prints no per-share figure excluding them, and $3.19 is in none of ex. 99.1, the trend report or the presentation. $3.40 is the only printed figure.
- Bar: none. `data/est-snapshots.json` has no NTRS row, and the feed's $2.9085 is likely on the vendor's ex-notable basis (against $3.40 it would read +16.9%), so the row shows $3.40 with no surprise and stays out of the beat record (0173's path).
- Nasdaq's figure: not readable from the sandbox (api.nasdaq.com unreachable), and production's sheet warned "Past report dates unavailable" at 18:25 UTC, so only the feed's $3.19 is confirmed. The entry matches both paths: by quarter label with Nasdaq down and by report day with Nasdaq up (both tested).
- Other quarters (out of scope): Q1 2026 feed $2.71 matches the printed figure. Q2 2026 $2.97 (printed $4.23) and Q4 2025 $2.69 (printed $2.42) are vendor figures. They sit lower on the sheet but still feed the beat record and could get a follow-up ticket.
- Tests: `tests/unit/ntrsSettled0194.test.ts` (entry, calendar row, worker history with Nasdaq down and up, Read, beat record, `og:description`).
