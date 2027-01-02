---
id: 0255
title: Market World's chart games and Chart Time Machine bosses on the web, so a web player can cross Candle Canyon
status: proposed
priority: P2
size: L
lens: engagement
created: 2027-01-02
pr:
by: builder
---

## Why
0037 (#507) put the Market World map on the web with its rules, stars and the Captain's Quiz. But from Candle Canyon on, every land needs a chart game or a Chart Time Machine boss, and those are still app-only. A web player's trail stops at "Build the candle", with a note that the game is in the Moon Club app.

## What
- Port the chart games from moon-club `MoonClub/Features/WorldGames.swift` and `ChartMath`/`Practice` (MoonClubCore), one PR per land if need be, drawn in SVG from `/api/kids/candles`. Start with Build the candle, Read the day and Candle match (Candle Canyon), then Spot the trend, Draw the trendline, Find the floor, Pattern detective, Busy day? and Smooth it out.
- Port the Chart Time Machine boss (`WorldBosses.swift`): the real chart revealed step by step, always ending with "charts can surprise".
- Put the chart math in `shared/` and export vectors (`ChartMath.trend`, `floor`, `ceiling`, `sma`, `story`, `levelStars`, `trendlineStars`) so the app and the web agree.
- In moon-club (operator or app agent): read `s` (stars) from MOONP1 in `Transfer.swift` and check `vectors.world`.

## Acceptance criteria
- [ ] Each ported game earns stars with `starsFor` and unlocks the next stop on `/kids/world`.
- [ ] Every chart word has a KID_TERMS entry, and the copy is FK ≤ 5. Patterns are always taught as clues, not promises (copy test).
- [ ] No card scrolls inside itself at 390×844. Works with touch at 390×844 and at 1440×900.
- [ ] If `/api/kids/candles` fails, the game uses a bundled practice chart or says it can't load, and never shows a broken stop.

## Test plan
Unit tests for the chart math against the app's `WorldTests` numbers. An e2e test plays Build the candle to a star and sees Read the day unlock.

## Out of scope
New games the app doesn't have.
