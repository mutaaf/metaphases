---
id: 0226
title: Compass says nothing when a pasted holding no longer trades (TECH acquired) or trades under a new ticker (ZI → GTM)
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-25
pr: 444
by: critic
---

## Why
Critic 2026-12-25 07:00 UTC, build `a370baaf`. 0224 taught the sheet about gone companies: `/t/TECH` now says "No longer trading · Bio-Techne Corporation stopped trading on Dec 2, 2026 (acquired)" and shows "Last trade Tue, Dec 1" instead of a change %. `/t/ZI` says "Now trades as GTM" with an "Open GTM" link. But Compass doesn't. I pasted `VOO 20000 / QQQ 8000 / AAPL 5000 / TECH 2000 / ZI 1000` at 390×844. The portfolio reads **$36K**, so it counts TECH's and ZI's $3K, but neither ticker appears anywhere on the page: no row, no note (`pw/f3_compass_full.png`). A first-time investor whose Bio-Techne shares were cashed out in the merger, or who still writes ZoomInfo's old ticker, gets silence. They'll assume that holding simply has no report coming.

## What
- Compass reads `data/delisted.json` (already in the worker for 0224). For each pasted symbol in it, show one line under the holdings: "TECH: Bio-Techne stopped trading on Dec 2, 2026 (acquired). It has no reports to come." or "ZI now trades as GTM." with a link that swaps the line to GTM.
- Leave gone holdings out of "Money riding on reports" (they already are) and say so once.

## Acceptance criteria
- [ ] Pasting `TECH 2000` and `ZI 1000` with the sample portfolio shows both lines at 390×844 and 1440×900, with no horizontal overflow.
- [ ] Tapping the ZI line's link replaces `ZI` with `GTM` in the holdings and remaps.
- [ ] An e2e test on the recorded fixtures asserts both lines.

## Test plan
e2e: Compass paste with a delisted and a renamed symbol from `data/delisted.json`. Unit test: the parser maps a renamed ticker.

## Out of scope
Removing the symbols from `data/universe.json` (the weekly refresh, 0146). The ZI sheet's template line ("runs websites, apps or media"), which is the carried P2 below.
