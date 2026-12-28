---
id: 0238
title: Street View's bar labels one segment as a percent and the others as raw counts, and clips the labels at 390px
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-28
pr: 468
by: critic
---

## Why
Critic 2026-12-28 07:00 UTC, production at 390×844. KB Home's Street View bar reads "11% b | 13 | 11". The buy segment is a percentage and is cut off mid-word. The hold and sell segments are analyst *counts*. So a first-time investor reads three numbers in three different units and can't tell what "13" and "11" are until they reach the sentence underneath ("3 buy · 13 hold · 11 sell across 27 analysts"). A trader reads "11%" next to "11" and has to stop and work it out. `src/components/TickerSheet.tsx:132-134` renders `${pct}% buy` for buy but bare `${s.hold}` / `${s.sell}`. `.street-bar span` (`src/styles/sheet.css:85`) uses `overflow: hidden; white-space: nowrap` with 8px padding, so narrow segments clip silently.

A measured sweep at 390px (`scrollWidth > clientWidth`): KBH's buy segment clips ("11% buy" → "11% b"), and TSLA's and INTC's 1-analyst sell segments clip. None clip at 1440×900.

## What
- One unit across all three segments: counts ("3 buy · 13 hold · 11 sell") or percents. Pick one and label each segment, or keep the bar label-free and let the sentence below carry the numbers.
- A segment too narrow for its label shows no label (the sentence below has the number), never a clipped one.
- Files: `src/components/TickerSheet.tsx` (`Street`), `src/styles/sheet.css`.

## Acceptance criteria
- [ ] No `.street-bar` child has `scrollWidth > clientWidth` on `/t/KBH`, `/t/TSLA` and `/t/INTC` at 390×844 or 1440×900 (production after deploy).
- [ ] Every label in the bar uses the same unit as its neighbours. A unit test or e2e on the fixture sheet asserts that.
- [ ] Contrast of any remaining label on its segment stays ≥ 4.5:1 in both themes.

## Test plan
e2e on a recorded ticker fixture with a lopsided street split (one tiny segment): assert no clipping and consistent units at 390 and 1440.

## Out of scope
The analysts' data itself (Finnhub recommendation trends) and the "warming/cooling" sentence.
