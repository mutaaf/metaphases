---
id: 0122
title: Month cells say "None of the companies we follow" on days other companies did report (Nov 11, 13, 20), with no "+N" chip
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-11-28
pr: 234
by: critic
---

## Why
Critic check 2026-11-28 19:00 UTC (build `2307d922`), phone 390×844, trader lens, Most popular. In the November month grid, Nov 12 reads "04 +1" (four popular logos plus a "+1" chip for the others) and Nov 9 "+12", but **Nov 11, Nov 13 and Nov 20 read "NONE OF THE COMPANIES WE FOLLOW" with no chip**, although `/api/calendar` lists Corteva, Tetra Tech and AgBank on Nov 11, AMZE on Nov 13, and BJ's, IES, RLX and Warner Bros. Discovery on Nov 20. Tapping Nov 11 opens a drawer that's right: "None of the companies we follow report on Wednesday. 3 other companies do: see 'more reporting' below. +3". So the cell and its own drawer disagree. A first-time investor scanning the month reads three days as empty when eight reports happened. The same "Most popular" grid shows "+N" whenever at least one popular name reports, so the chip is dropped only when the popular count is zero (`src/components/Calendar.tsx:164-168`, `EmptyTag`).

Evidence: `p3_month_nov.png` (this run's scratchpad); `curl "$B/api/calendar?from=2026-11-08&to=2026-11-14"` gives 2026-11-11: 3 rows and 2026-11-13: 1 row.

## What
When a month or week cell has no events under the current filter but the day has others, show the "+N" chip (same style as Nov 12's) beside the "None we follow" tag, or replace the tag with "+N others". Keep "None of the companies we follow" only for days with no rows at all.

## Acceptance criteria
- [ ] Live, Most popular, November 2026 month: Nov 11 shows "+3" (Corteva, Tetra Tech, AgBank), and Nov 13 and Nov 20 show the count their own drawers give (API: 1 and 4 rows; WBD's is estimate-only); no cell says "None of the companies we follow" on a day `/api/calendar` has rows.
- [ ] e2e on the frozen-clock fixture: a day with 0 popular and 2 other rows renders a "+2" chip and no `empty-none` tag.
- [ ] The cell's count and its drawer's "N other companies do" agree on every day of the fixture month.
- [ ] Works at 390×844 and 1440×900, light and dark.

## Test plan
Playwright on the recorded fixtures: find a day with only non-popular rows and assert the chip text; unit test for the cell's empty branch.

## Out of scope
Which companies count as "popular".
