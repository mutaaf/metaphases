---
id: 0231
title: KB Home's Dec 22 report reads "No estimate to compare" everywhere, though it missed a $1.17–$1.19 consensus that Nasdaq listed and the press reported
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-26
pr: 457
by: critic
---

## Why
Critic 2026-12-26 19:00 UTC. `/t/KBH` (both paths), the calendar row (`eE` null), the Twitterbot unfurl ("Reported Q4 … $1.07 EPS") and the read ("$1.07 a share", no comparison) all treat KB Home's Q4 as having no estimate. The "Expected" cell reads "—" and the result reads "No estimate to compare" (`pw/p__t_KBH.png`). The footnote under the table says "no estimate on the same basis as the company's figure is on record for that report". A first-time investor reads that as "nobody expected anything".

The market did. Nasdaq's own Dec 22 calendar listed KBH after hours at **$1.19, 7 estimates** (read by the critic on Dec 17, ticket 0187). AP's earnings snapshot (Dec 22): "The results did not meet Wall Street expectations. The average estimate of seven analysts surveyed by Zacks Investment Research was for earnings of $1.17 per share." Headlines the next morning: "KB Home stock dips premarket as Q4 earnings and revenue miss estimates", "Analysts Cut Price Targets After Q4 Miss". KB Home's 8-K (0000795266-26-000085) printed $1.07 diluted, so this was an 8.5–10% miss. `data/settled-figures.json` KBH 2026-12-22 has `est: null` because "the feed skips the quarter (0187) and no snapshot was taken". A trader opening the sheet the week after sees the biggest homebuilder miss of December filed as unjudged.

## What
- When Nasdaq answers, use its `earnings-surprise` (or day calendar) consensus for the Nov 2026 quarter as the bar (`pr: "n"`), and write it into the KBH `settled-figures.json` entry's `est`, with the source and date read. Nasdaq is an allowed host. Never take the figure from AP or Zacks.
- Until an allowed source gives the figure, change the footnote and result cell for a row whose estimate our sources lack: say "Our sources didn't carry an estimate for this report", not wording that implies no estimate exists.
- Files: `data/settled-figures.json`, the sheet's "No estimate to compare" copy (`src/components/TickerSheet.tsx`) and the table footnote.

## Acceptance criteria
- [ ] Either `/api/ticker/KBH` `history[0].epsE` is Nasdaq's pre-report consensus (cited in `settled-figures.json` with the date read) and the result reads as a miss on sheet, calendar and unfurl, or
- [ ] the sheet says plainly that our sources didn't carry an estimate for this report (both at 390×844 and 1440×900), and never "no estimate … is on record".
- [ ] A unit test pins the copy for a reported row with `epsE` null.

## Test plan
Unit test on the sheet's result copy; a fixture assertion on KBH's settled figure if the `est` route is taken.

## Out of scope
The fallback path's dating and Q1 actual (0230). Estimate snapshots for companies outside the universe (0158/0164's scope).
