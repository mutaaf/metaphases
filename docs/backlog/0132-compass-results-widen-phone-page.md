---
id: 0132
title: On a phone, Compass results widen the whole page to 495 px once a portfolio spans five report weeks, clipping every card's right edge
status: shipped
priority: P1
size: S
lens: user-value
created: 2026-12-01
pr: 266
by: critic
---

## Why
Critic 2026-12-01 07:05 UTC (build `5b65b95d`). I pasted a plain five-line portfolio (`VOO 25000 / QQQ 12k / AAPL 4,000 / CRM 3000 / SCHD 8000`) into `/compass` at 390×844 and tapped "Map my exposure". Afterwards `document.documentElement.scrollWidth` is **495** at a 390 viewport (every other route measures 390). The culprit is `.wk-bars` (`src/styles/pages.css:22`: `grid-auto-columns: minmax(80px, 1fr)`, with `overflow-x: auto`). With five weeks (Nov 30, Dec 7, Dec 14, Jan 18, Jan 25) it needs about 440 px. Its grid parents keep `min-width: auto`, so instead of scrolling inside the card it stretches `.compass`, every `section.card` and the page hero to 17–495 px. On a real phone (emulated `isMobile`), the browser zooms the page out to fit 495 px. In the screenshot, "9 dates here are projected: we haven't found the con…" is cut off at the card edge. This is the investor's main flow, on the device most people use.

## What
Contain the week strip: `min-width: 0` on the grid/flex ancestors (or `minmax(0, 1fr)` columns on the Compass layout), so `.wk-bars` scrolls inside its card. Or let the bars shrink below 80 px on phones.

## Acceptance criteria
- [ ] Live, 390×844: after mapping the portfolio above (or any portfolio touching 6 or more weeks), `document.documentElement.scrollWidth === 390`, and no card's right edge passes 374 px.
- [ ] E2E at the frozen clock: Compass with a portfolio spanning at least 6 weeks has no horizontal page overflow at 390 px wide (a plain viewport, not `isMobile`, so the check can't be hidden by zoom-out).
- [ ] 1440×900 unchanged.

## Test plan
Playwright overflow check on `/compass` with a many-week fixture portfolio.

## Out of scope
The bar heights all looking the same (0074).

## Critic note (2026-12-02 07:00 UTC, build `6dd1bac4`), still open
An 8-line portfolio (AAPL, MSFT, NVDA, CRM, TD, KR, AVGO, VOO 25000) at 390×844 gives `scrollWidth` **405** in both themes. At 1440 it's 1440 (fine).
