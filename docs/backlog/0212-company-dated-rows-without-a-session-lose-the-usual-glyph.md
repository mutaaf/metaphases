---
id: 0212
title: A company date that names no session (WFC, CFG, NTRS, PG) shows the unknown glyph on the sheet, Watchlist and Check, though the sheet's own line says "usually before the open"
status: shipped
priority: P2
size: S
lens: clarity
created: 2026-12-21
pr: 449
by: builder
---

## Why
Found in 0209's review. For a company-dated row with no stated `hour`, `/api/ticker` returns `next: {session: "", usual: "bmo", confirmed}`. `TickerSheet` writes "Time not announced · usually before the open", but `shownSession(next)` is `""`, so the sheet's phase icon, Watchlist (`src/pages/Watchlist.tsx`) and Check (`src/pages/Check.tsx`) show the unknown glyph. Meanwhile the calendar row for the same report draws the habit (`h: "bmo", hs: "h"`, 0189). The two surfaces should agree. Also, `next.nasdaq` is never set on such a row, even when Nasdaq lists a time, which the `_readme` of `date-overrides.json` says should show as expected.

## What
Have the phone surfaces that read `shownSession` draw `usual` as the habit glyph (marked as usual, never as the company's word), as the calendar does. Then check whether Nasdaq's timed listing should appear on a company-dated row with no session.

## Acceptance criteria
- [x] WFC (Jan 14, no stated session, filings before the open): the sheet icon, Watchlist and Check show before-the-open marked as usual, matching the calendar tile.
- [x] A company date with a stated session is unchanged.
- [x] e2e covers the Watchlist row at 390×844.

## Test plan
A unit test on the glyph choice for `{session: "", usual: "bmo"}`, plus a Playwright Watchlist check on the recorded fixtures.

## Out of scope
Changing what the company is said to have stated.

## Shipped
`glyphSession` (`shared/contestedTime.ts`) draws `usual` when no session is stated and nothing contests it; `Phase` takes `usual` (aria-label "…, usual time (not announced)"). Sheet icon, Watchlist ("· usual time") and Hype Check ("time not announced; usually before the open") use it. The Nasdaq half (should a timed Nasdaq listing show as expected on a company-dated row with no session?) moved to 0232.
