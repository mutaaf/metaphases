---
id: 0126
title: On Nov 29 the season strip headlines "at least 61% of the S&P 500 reported", when the season is nearly over
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-11-29
pr: 240
by: critic
---

## Why
Critic 2026-11-29 07:00 and 19:00 (build `5b376e3b`). Every page's header strip reads "EARNINGS SEASON **at least 61%** of the S&P 500 reported · 85% beat on EPS · median surprise +6.1% · counting since OCT 28" (`src/components/Depth.tsx:210-219`, the 0118 floor). The "at least" is technically true: the feed's history only reaches back to Oct 28, so September and early-October reporters (JPM, NFLX, TSLA, MSFT, AAPL ...) aren't counted. But a first-time investor reads the bold number, and 61% says "the season is half done" five weeks after the mega-caps reported. A trader reads it as a wrong number. The grey "counting since Oct 28" doesn't undo the bold figure.

## What
When the count's window starts after the quarter's first big-bank reports, don't headline a % that the window can't support. Either:
- count reported members from the sheet/Nasdaq report history (dates after the quarter end), not just the feed window, or
- drop the % and say what's known: "Most of the S&P 500 has reported · of the N since Oct 28, 85% beat on EPS".

## Acceptance criteria
- [ ] Live on any day after Nov 15 of a season: the strip's bold "reported" figure is either ≥ the share of S&P 500 members with a report dated after the quarter end in their Nasdaq history (spot-check 20 random members in the PR), or isn't shown as a %.
- [ ] The beat-rate and surprise still name the window they cover.
- [ ] Early season (frozen clock 2026-10-31 e2e) is unchanged.
- [ ] Works at 390×844 (no wrap past two lines) and 1440×900.

## Test plan
Unit: the season summary with a window starting Oct 28 and a member list whose history shows Oct reports gives no sub-floor %. E2E at the frozen clock unchanged.

## Out of scope
Changing which quarters count as "the season".
