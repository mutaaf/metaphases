---
id: 0020
title: Weekly shareable recap: "your week in earnings" story card
status: shipped
priority: P2
size: S
lens: growth
created: 2026-11-01
pr: 477
by: operator
---

## Why
Socials run on recaps. A Friday-evening 9:16 card — "Your companies this week: 3 reported, 2 beat, NVDA moved +8%" — is something she'd post, and every post is a link back.

## What
- A `recap` story at the end of Today on Fri/Sat/Sun, built from the week's reported events for her watchlist + holdings (falls back to the biggest names).
- Worker route `/og/story/recap.png?s=…` (symbols in the query, ≤ 12) reusing `shared/story.ts` + the resvg pipeline.

## Acceptance criteria
- [ ] Only real reported results; "no reports this week" handled
- [ ] Card text fits at 1080×1920 for 12 symbols
- [ ] Share uses the same native-share / download path as Today

## Test plan
Unit test the recap aggregation and SVG text; Playwright that the card appears on a Saturday with the share button.

## Out of scope
Push delivery of the recap (see 0017).

## Shipped (2026-12-29, builder)
- Today ends Fri–Sun with a recap card before the closing card: her companies (holdings, watchlist, then fund look-through by dollars) that reported Mon–today, else the week's six biggest tracked reports. Each row carries the calendar's own result chip (`reportResult` + `resultChip`, shared by both). No moves: the calendar has no post-report reaction per row, and nothing is invented.
- A recap read with any "Couldn't load" warning or a day still loading shows no recap (client) and falls back to the site card (worker), never a short week.
- `/og/story/recap.png?s=…` (≤ 12 tickers, `parseRecapSymbols`) or with no `s` (the week's biggest): the worker reads the calendar and judges the rows itself; nothing but tickers comes from the URL. Cached per hour.
