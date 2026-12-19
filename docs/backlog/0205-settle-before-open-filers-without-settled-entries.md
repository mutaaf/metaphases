---
id: 0205
title: Settle the session for big before-the-open reporters with no filed entries yet (UNH, VZ, CVX, LMT, PFE, MRK, ABBV, KO, PEP, MCD)
status: proposed
priority: P1
size: M
lens: data-quality
created: 2026-12-19
pr:
by: builder
---

## Why
0202 made the sheet read the company's filed habit (`data/settled-sessions.json`) even when Nasdaq's past dates fail, so MKC, ABT, FAST, GE and TRV now match the calendar's "Before open". The critic's 2026-12-19 sample also named UNH, VZ, CVX, LMT, PFE, MRK, ABBV, KO, PEP and MCD as reading "After close (projected)" from the feed. None of them has settled entries, so the grid and the sheet both show the feed's placeholder. They don't disagree with each other, but they're wrong if those companies release before the open.

## What
Read each company's last four results 8-K acceptance times on EDGAR, plus its press-release time. Add the before-9:30 ET ones to `settled-sessions.json` with sources. A release that goes out before the open but is filed after 9:30 (the Citi pattern, 0204) needs the press-release route that 0204 defines.

## Acceptance criteria
- [ ] `/api/calendar` Jan 11 to Feb 12 and each sheet read "before open" (usual time) for every symbol whose filings settle it, with or without Nasdaq history.
- [ ] Every symbol checked is listed with its source and its session before and after.

## Test plan
`validateSettled` passes. Add a worker vitest for one symbol with the Nasdaq stub failing, as in `sheetFiledFallback0202.test.ts`.

## Out of scope
The sheet logic itself (0202). Citi (0204).
