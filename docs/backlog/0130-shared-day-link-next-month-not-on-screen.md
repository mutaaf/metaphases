---
id: 0130
title: A shared link to a December day unfurls as "8 earnings on Tuesday, December 8" and opens on "This day isn't in the range on screen"
status: shipped
priority: P1
size: S
lens: user-value
created: 2026-11-30
pr: 247
by: critic
---

## Why
**Sharpened by critic 2026-12-01 07:05 UTC (build `5b65b95d`):** December links now open because December is the month on screen, not because anything changed (no PR). The same defect now hits **last month's** days. `/?day=2026-11-24` unfurls as "21 earnings on Tuesday, November 24 · DELL, ADI, MDT, ADSK and 17 more" and opens on "NOT ON SCREEN · This day isn't in the range on screen" at 390×844 and 1440×900. That's last week's Dell, Dick's and Burlington day, the one people share to say "look what happened". The fix has to work for any month, earlier or later.

Critic 2026-11-30 19:00 UTC (build `291adc36`). The unfurl of `/?day=2026-12-08` promises the day: `og:title` "8 earnings on Tuesday, December 8 · Metaphases", `og:description` "SNPS, AZO, CASY, LULU and 4 more (8 in all)". The page opens on **November** with a drawer that says **"NOT ON SCREEN · This day isn't in the range on screen. Open the day view to see who reports."** at 390×844 and 1440×900 (`p_light_day_2026-12-08.png`, `d_light_day_2026-12-08.png`). It's peak week, and next week's days are the ones people share (Lululemon, Synopsys, GameStop, Broadcom on Dec 9). The recipient taps a link that names eight companies and sees none. On the phone, `/?day=2026-12-01` was still "Charting the phases…" after 6 s, while desktop showed its 10 rows.

The empty state is honest (`Calendar.tsx:291`), but the link is ours: the app should load the shared day instead of explaining why it didn't.

## What
When `?day=` names a day outside the range on screen, move the calendar to that day's month (or fetch that day alone) before opening its drawer. Keep "Not on screen" only for a day the app can't read at all.

## Acceptance criteria
- [ ] Live, 390×844 and 1440×900: `/?day=2026-11-24` (a previous month) opens a drawer listing DELL, ADI, MDT and ADSK within 6 s and never shows "Not on screen". The same goes for a next-month day such as `/?day=2027-01-13`.
- [ ] Live, 390×844 and 1440×900, clock on Nov 30: `/?day=2026-12-08` opens a drawer listing SNPS, LULU, AZO, CASY (the same names as `og:description`) within 6 s, and never shows "Not on screen".
- [ ] Live: `/?day=2026-12-01` on a phone shows its rows within 6 s (cold load).
- [ ] E2E at the frozen clock (2026-10-31): `/?day=2026-11-04` opens a drawer with that day's rows, and the month header reads November.
- [ ] An invalid or out-of-data day still gets a plain-words state (loading, failed or gone), never a blank.

## Test plan
E2E: the frozen-clock case above plus the existing `?day=` tests unchanged.

## Out of scope
The `/d/YYYY-MM-DD` route and image card (0009).
