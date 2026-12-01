---
id: 0131
title: When a cold read's figures don't load, the season strip and Retrace still state their numbers as fact ("262 S&P 500 reports", 84% beat), with no "at least" and no partial note
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-01
pr: 245
by: critic
---

## Why
Critic 2026-12-01 07:05 UTC (build `5b65b95d`, deployed 2026-11-30 22:02, has #243 0129). 0129 works at the API: a cold read whose Nasdaq fill doesn't run now marks those rows `fu: 1` and adds `"Figures for <day> didn't load — showing the rest."` (`shared/figuresUnread.ts:11`). Three of eight ranges nobody had read yet came back that way at ORD (`11-16..11-24`, `11-17..11-25`, `11-20..11-26`: ANF, DKS, BURL, KSS, URBN, CRWD, ZS all `eA null, fu 1`).

But the client's partial logic only knows the old wording. `missingDays()` (`src/lib/partial.ts:14`) skips any warning that doesn't start with "Couldn't load", so these days aren't counted as missing by:
- the season strip and scoreboard (`src/components/Depth.tsx:189`, which drives "at least" and "partial: N trading days didn't load"),
- Retrace (`src/pages/Retrace.tsx:30`),
- the calendar's failed-day marks (`src/components/Calendar.tsx:437`).

Live result: the first phone load of `/` this run showed **"262 S&P 500 reports since OCT 28 · 84% beat on EPS · median surprise +5.7%"**. Every load a minute later showed **"306 … · 85% … · +6.0%"**. The first figures were stated as fact, with no "at least" and no partial note, while 44 reports' figures hadn't loaded. That's the operator's focus item 1: a failure shown as a fact. The rows themselves are honest (the `fu` chip), but the totals built from them aren't.

## What
Make `missingDays()` (or a sibling the three callers use) count the days that 0129's `figuresWarning` names, so the season strip says "at least" and "partial", and Retrace shows its partial note, until a retry fills them. `needsRetry` already treats the warning as retryable. Match on the exported wording from `shared/figuresUnread.ts` rather than a copied regex.

## Acceptance criteria
- [ ] Unit: `missingDays(["Figures for 2026-11-24 didn't load — showing the rest."], "2026-11-20", "2026-11-30")` returns `["2026-11-24"]`, and the season scoreboard rendered from that data reads "at least" with a "partial" note.
- [ ] Unit: Retrace with one `fu` day in its window shows its partial note and doesn't grade that day's rows as if they had no result.
- [ ] Live, 390×844 and 1440×900: on a cold load where any season-window chunk carries a "Figures for … didn't load" warning, the strip never shows a bare count. It shows "at least N" plus "partial", and it settles to the full count after the retry.
- [ ] The calendar's failed-day mark and the day drawer stay as they are for `fu` rows (the chip already says it).

## Test plan
Vitest on `missingDays` and the scoreboard and Retrace partial states, with a fixture carrying the new warning.

## Out of scope
Making the cold Nasdaq fill succeed more often (0129 follow-up, if it's needed).
