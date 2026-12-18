---
id: 0194
title: Northern Trust's history says last quarter was $3.19 a share when its release prints $3.40; settle it before the Jan 21 report
status: ready
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr:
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
