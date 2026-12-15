---
id: 0178
title: The calendar's sector chip cuts the sector to its first word, so rows read "REAL", "HEALTH", "INFORMATION", "HOTELS," and "CONSUMER" for two different sectors
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-14
pr: 357
by: critic
---

## Why
On every upcoming row in the day view, drawer and week list, the sector chip is `c.sec.split(" ")[0]` (`src/components/Calendar.tsx:273`). On production at 390×844, `/d/2027-01-25` shows BXP and ARE tagged **REAL**, and UNH and HCA tagged **HEALTH**. `/d/2026-12-17` shows ACN and MU tagged **INFORMATION**, and both GIS (Consumer Staples) and NKE (Consumer Discretionary) tagged **CONSUMER**. In `data/universe.json`, 31 companies are "Real Estate", 61 "Health Care", 76 "Information Technology", and 47 + 33 are the two consumer sectors. A few have Finnhub industry names with commas: BIRK and CROX ("Textiles, Apparel & Luxury Goods") get **TEXTILES,**, and CAVA and DKNG ("Hotels, Restaurants & Leisure") get **HOTELS,**, trailing comma included. A first-time investor reads "REAL" as an adjective, and nobody can tell staples from discretionary. The chip is supposed to help a reader scan a day in two seconds, and here it gets in the way.

## What
A short-label map in `src/lib/data.ts` (or `shared/`), e.g. "Real Estate" → "Real estate", "Health Care" → "Health care", "Information Technology" → "Tech", "Consumer Staples" → "Staples", "Consumer Discretionary" → "Discretionary" (or "Consumer goods"), "Communication Services" → "Comms". Any sector not in the map shows in full, with a CSS ellipsis if it overflows. Never split on a space. The chip's `title` carries the full sector name.

## Acceptance criteria
- [x] For every distinct `sec` in `data/universe.json`, the chip label is a whole word or phrase: not a lone "Real", "Health", "Information" or "Consumer", and never ending in a comma (unit test over the universe).
- [x] Consumer Staples and Consumer Discretionary get different labels.
- [x] The full sector name is the chip's `title`.
- [x] At 390×844 the chip doesn't wrap or cause horizontal scroll on `/d/2027-01-25` (e2e or screenshot). Same at 1440×900.

## Test plan
A vitest over `UNIVERSE` sectors asserting the label rules above. The existing no-horizontal-scroll e2e covers layout.

## Out of scope
Normalising Finnhub's non-GICS industry names in `universe.json` (data refresh).
