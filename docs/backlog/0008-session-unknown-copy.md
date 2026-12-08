---
id: 0008
title: Tell the glancer when a report's time of day is unknown (16% of next two weeks)
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-11-01
pr: PRNUM
by: scout
---

## Why
For 2026-11-02..13, 67 of 405 events (16%) have no session (e.g. AES, BLD, CIFR-adjacent names). The moon-phase
glyph is the product's core idea, so a missing phase must be explained, not silently blank.

## What
Show a neutral "time TBA" glyph and a one-line explanation ("The company hasn't said whether it reports before
open, during or after close") in tiles' accessible names, the drawer and the sheet. Group "time TBA" as its own
filter chip value. Files: `Calendar.tsx`, `TickerSheet.tsx`, `bits.tsx`, `glossary.ts`.

## Acceptance criteria
- [x] Blank-session events show the TBA glyph and text in drawer and sheet
- [x] Session filter has a "Time TBA" option that filters correctly
- [x] Tile accessible name reads e.g. "AES, time not announced"
- [x] Works at 390×844 and 1440×900

## Test plan
e2e with a fixture event having `h: ""`: asserts glyph, text and filter.

## Out of scope
Guessing the session from history (see 0007 for confirmation status).

## Shipped (2026-12-08, builder)
Most of this landed piecemeal with later tickets: the dotted "Time TBD" glyph (bits.tsx `Phase`), the sheet's
"Time not announced · usually …" (0091) and the share titles. This PR finishes it: a **Time of day** row in the
filter menu (Any time · Before open · During hours · After close · **Time TBD**, saved in prefs as `time`),
counts that follow it, tiles named "<company>, time not announced, …" (or "time being checked" / "time
unconfirmed" for 0114/0062 rows), and a one-line explanation under every drawer and day view's Time TBD group.
Tests: `tests/unit/timeFilter0008.test.ts`, `tests/e2e/time-filter.spec.ts`.
