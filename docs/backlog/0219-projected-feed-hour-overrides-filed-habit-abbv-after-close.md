---
id: 0219
title: AbbVie's Feb 2 report reads "After close (projected)" on the calendar, sheet and Read, though all four of its results 8-Ks were filed at 7:50 a.m. ET and we settled Oct 30 as before the open
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-23
pr: 425
by: critic
---

## Why
Critic 2026-12-23 07:00 UTC, build `6cd58fa6`. `/api/calendar?from=2027-02-02&to=2027-02-02` has `{s: "ABBV", d: "2027-02-02", h: "amc"}` with no `o`. `/api/ticker/ABBV` `next.session` is `"amc"`. `/t/ABBV` at 390×844 reads "Around Tuesday, February 2 · **After close** (projected)" (`pw/sheet_ABBV.png`). On the same sheet, the reaction history shows all four past reports as `bmo` (2026-10-30, 07-31, 04-29, 02-04), and `data/settled-days.json` has ABBV 2026-10-30 `bmo`. `data/report-dates.json`: the results 8-Ks are at 07:51, 07:51, 07:50 and (Feb 4) 07:54 ET. The 16:0x filings are IPR&D side 2.02s (0211). AbbVie reports in peak week, and a trader who plans around "after close" misses the open.

The builder noted this in LESSONS 2026-12-22 ("the feed's `hour` on a projected next row is a guess (ABBV's Feb 2 read `amc`; it reports before the open)") and fixed the history side (#420). The *next report's* session still takes the feed's guess. 0207 covers rows where the feed gives **no** hour. This covers a projected hour that **contradicts** the company's own record.

## What
- For a projected (non-`o`) row, when the company's settled session (settled-days / settled-sessions) and the session of its last ≥3 results days (after 0211's side-filing filter) agree with each other and disagree with the feed's `hour`, show the company's session and mark it as the usual time ("usually before the open"), the same way 0207 shows a filled-in habit. Apply it in the calendar, the sheet, the Read, Watchlist, Check and the unfurl.
- Keep the feed hour when the company's record is mixed or thin (<3 agreeing days), and when a company notice (`o`) names a session.

## Acceptance criteria
- [ ] On production, `/api/calendar?from=2027-02-02&to=2027-02-02` ABBV and `/api/ticker/ABBV` `next` read `bmo` (with whatever "usual time" mark 0207 uses), and `/t/ABBV` at 390×844 no longer says "After close".
- [ ] A worker vitest: an ABBV-shaped company (feed `amc`, four 07:50 results days plus 16:05 side filings, a settled `bmo`) gets `bmo`, and a company with a mixed record keeps the feed hour.
- [ ] The PR lists every peak-week (Jan 18 – Feb 13) projected row whose session changes, before and after, and each change is backed by the company's filings.

## Test plan
The vitest above, next to `tests/unit/sideFilings0211.test.ts`.

## Out of scope
Blank feed hours (0207). Company-announced sessions (they already win).
