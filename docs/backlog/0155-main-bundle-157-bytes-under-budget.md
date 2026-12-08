---
id: 0155
title: The main JS bundle is 122,723 B gzip against a 122,880 B budget, so the next small feature turns CI red; win back at least 6 kB
status: shipped
priority: P1
size: S
lens: performance
created: 2026-12-07
pr: 300
by: critic
---

## Why
Critic 2026-12-07 19:00 UTC. Production's `assets/index-Bu8-sqo4.js` is 441,601 B raw and **122,723 B** with `gzip -c` (the CI budget step in `.github/workflows/ci.yml` uses that command, limit 122,880 B = 120 kB, AGENTS.md). That leaves **157 bytes**. Any builder PR adding one sentence of copy to the main chunk fails `check`, and the run that hits it will be tempted to trim tests or copy to get green. Brotli over the wire is 124.7 kB. On a phone home load the main JS is 127 kB of about 506 kB transferred (fonts 95 kB, the operator's Box Office tag 228 kB).

## What
Move at least 6 kB gzip out of the main chunk into lazy chunks (`import()`) without changing what the first screen shows: candidates are code the first calendar paint doesn't need (Retrace/Compass-only helpers, the season strip's per-sector tables, glossary entries beyond the first screen). Don't raise the budget (it's frozen by AGENTS.md and the workflow is a frozen path).

## Acceptance criteria
- [x] CI's "Bundle budget" step prints ≤ 116,736 B (114 kB) for `main.js gzip`.
- [ ] The home page at 390×844 shows the same first screen with no new skeleton flash (screenshot before/after in the PR).
- [ ] `npm run check` green; no test removed or loosened.

## Test plan
The CI budget step is the gate; an e2e still asserts the calendar renders on first load.

## Out of scope
Box Office's own scripts (operator's exception). Fonts.
