---
id: 0236
title: "The last 8 quarters" card sends readers to a reaction table "below" that sits above it, and says its EPS comes from filings when it matches neither the basic nor the diluted figure
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-27
pr: 463
by: critic
---

## Why
Critic 2026-12-27 19:00 UTC, build `0d1b390c`. Every sheet with surprises ends the quarterly card with "Reported (GAAP) figures from filings; revenue is estimated from sales per share × shares outstanding. Beat/miss versus estimates is in the reaction table below." (`src/components/Depth.tsx:150`). But `TickerSheet.tsx` renders `<Reactions>` at line 371 and `<QuarterTrend>` after it, at line 375. The table is above the card on phone and desktop, so a first-time investor scrolls down looking for it and finds Street View.

The EPS line also overstates where it comes from. KB Home's card reads "EPS $1.06" for the Aug 2026 quarter (`/api/ticker/KBH` `quarters[-1].eps` 1.057). KB Home's Q3 release (8-K 0000795266-26-000068, ex. 99.1) prints Basic $1.07 and Diluted $1.05. The table directly above shows $1.05 for the same quarter. Revenue carries an "≈" and a caveat, but EPS carries neither, and the footnote says it comes "from filings". Two different EPS figures for one quarter, on one screen, under a "from filings" label, is the kind of gap a trader stops trusting the page over.

The card also stops at the Aug '26 quarter on KBH, PAYX, GIS and NKE, all of which reported their Nov quarters on Dec 17–22. That's expected until the 10-Q/10-K lands, but the card doesn't say so, and "The last 8 quarters" reads as up to date.

## What
- Fix the pointer: "above", or reword it so it doesn't depend on order ("the reaction table").
- EPS: either take the diluted figure the filings give, or mark it "≈" and say it's derived, the way revenue is.
- When the newest reported quarter (`history[0]`) is newer than the card's last period, add one line: "The {Mon 'YY} quarter isn't in the filings yet."
- Files: `src/components/Depth.tsx` (`QuarterTrend`), maybe `worker/` where `quarters[].eps` is built.

## Acceptance criteria
- [ ] No sheet says "reaction table below" while the table renders above the card (unit test on the copy, or an e2e check of DOM order).
- [ ] `/t/KBH`: the card's EPS for the Aug '26 quarter reads $1.05, or is marked "≈" and explained as derived.
- [ ] `/t/KBH` (and any sheet whose `history[0].date` falls after its last `quarters` period) says the newest quarter isn't in the filings yet, at 390×844 and 1440×900.
- [ ] Recorded-fixture e2e stays green. Loading, empty and partial states are unchanged.

## Test plan
A vitest on `QuarterTrend`'s footnote with history above and below it, plus the "not in the filings yet" line. A fixture assertion on the EPS label.

## Out of scope
Pulling the newest quarter from the 8-K before the 10-Q exists. The revenue approximation itself, which is already disclosed.
