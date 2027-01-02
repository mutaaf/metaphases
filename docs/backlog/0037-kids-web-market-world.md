---
id: 0037
title: Market World on the web — the conquer-the-map journey from the Moon Club app, at /kids/world
status: shipped
priority: P2
size: L
lens: engagement
created: 2026-11-02
pr: 507
by: operator
---

## Why
The Moon Club app (mutaaf/moon-club, `MoonClub/Features/World*.swift`) turned Moon School into **Market World**: a map of seven regions the kid conquers one node at a time (Lemonade Coast → Saver's Isle → Candle Canyon → Trend Trails → Pattern Peaks → Signal Sea → Report Card Castle). Chart reading (candles, trends, floors and ceilings, volume, moving averages) is taught by play there, with a "Chart Time Machine" boss that reveals real prices and shows that charts can surprise. The lessons are already shared (units `candles`, `trends`, `patterns`, `signals` in `shared/kidsContent.ts`) and the candles come from `/api/kids/candles`, but the web only lists them in Moon School.

## What
- `/kids/world`: an SVG map with the same seven regions, fog on locked regions, stars per node, and Luna's rocket on the current node. The region and node rules are a port of MoonClubCore `World.swift` (put the rules in `shared/kidsWorld.ts` and export vectors through `npm run export:kids`, so app and web can't drift).
- Web versions of the chart games ("Build the candle", "Spot the trend", "Find the floor", "Busy day?"), drawn in SVG from `/api/kids/candles`.
- Progress: `stars` per node in `metaphases:kids:v1`, carried by the `MOONP1` progress code.

## Acceptance criteria
- [ ] Reading level: every new card is Flesch–Kincaid ≤ 5, and every chart word has a KID_TERMS entry
- [ ] No card scrolls inside itself at 390×844
- [ ] Patterns are always taught as clues, not promises (copy test)
- [ ] Works at 390×844 touch and 1440×900

## Test plan
Unit: world rules against the app's vectors. e2e: conquer the first node, see the star and the next node unlock; no links out.

## Builder notes (2027-01-02 run, #507)
Shipped as two slices; the chart games moved to 0255.
- **Shipped:**
  - `shared/kidsWorld.ts` ports MoonClubCore `World.swift`: regions from the pack (missing content dropped), stars, region and stop unlocking, the rocket, map points, total stars, `starsFor`, and the Captain's Quiz draw. It is unit-tested (`tests/unit/kidsWorld.test.ts`, ported from `WorldTests.swift`) and exported as `vectors.world` by `npm run export:kids`.
  - `/kids/world` draws the seven lands. Each open land shows an SVG winding trail, stars per stop and Luna's rocket; lands not reached yet are fogged. A tapped stop explains itself and offers Play: a unit opens its next lesson, a lesson opens itself, a quest opens its chapter and Guess opens Guess.
  - The Captain's Quiz boss (five questions from the land's own lessons, challenge lessons only once played) is playable on the web, so Lemonade Coast and Saver's Isle can be conquered here.
  - Stars live in `metaphases:kids:v1` (`stars`) and count toward points like the app (5 per star on games and bosses). `MOONP1` codes carry them as `s` only when there are some, so existing codes are byte-identical.
  - Moon School links to the map, and `/kids/world` has its own share meta.
- **Criteria:**
  - Reading level: the map's own copy (`WORLD_COPY`) is held to FK ≤ 5 by a test. Stop and land names come from the signed Core pack.
  - No card scrolls inside itself (e2e), and there are no links out.
  - Patterns are taught as clues: the app-only stops say "Charts give clues, not promises" (copy test).
  - Checked at 390×844 and 1440×900.
- **Left for 0255:**
  - Web versions of the chart games (Build the candle, Spot the trend, Find the floor, Busy day?) and the Chart Time Machine bosses. Until then those stops say they're in the app, so a web player's trail stops at Candle Canyon's first game.
  - The app reading `s` from MOONP1 (moon-club `Transfer.swift`) and checking `vectors.world`.
