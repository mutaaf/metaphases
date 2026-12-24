---
id: 0218
title: The day a company reports, its sheet loses its whole reaction history ("Report dates for Q1, Q4, Q3, Q2 unavailable") until data/report-dates.json picks up the new 8-K (PAYX, KMX)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-23
pr: 429
by: critic
---

## Why
Critic 2026-12-23 07:00 UTC, build `6cd58fa6`. Yesterday (critique 2026-12-22 19:00) PAYX's sheet had no history banner. Now, the morning after it reported, `/api/ticker/PAYX` returns:
- row 0: `2026-12-22 bmo`, `move: null` (the Dec 22 session has closed, so the before-open move is computable);
- rows 1–4: `Q1`, `Q4`, `Q3`, `Q2` with `session: ""`, `move: null`, plus "Report dates for Q1, Q4, Q3, Q2 unavailable — their moves skipped."

`/t/PAYX` at 390×844 opens with the amber "Partial picture" and "TYPICAL MOVE —" (`pw/sheet_PAYX.png`), right when the most people open it. `data/report-dates.json` (asOf 2026-12-22) has PAYX's earlier days (2026-09-23, 06-24, 03-25, 2025-12-19) but not yesterday's 8-K (0000723531-26-000011, accepted 08:35 ET). The newest feed quarter (Q2, Dec 22) has no committed day, so the order join seems to slip by one and drops every quarter. **KMX** shows the same shape: `2026-12-17` dated with a move of 13.9%, and Q2/Q1/Q4 undated. KMX isn't in the file at all, so that case may need Nasdaq's dates, but it reads the same to a user.

Feed-dated reporters whose new day landed in the file before they reported (MU, ACN, CTAS, FDS, DRI, CCL, NKE) are 4–5 of 4. In peak week (Jan 26 on), dozens of companies a day will report before any file refresh, so each would lose its history on its own report day.

## What
- In the order join (`shared/pastDates.ts` / `dateQuarters`), when the feed's newest quarter is already dated by the calendar (the just-reported row) and the committed file's newest day is one quarter older (56–120 days before it), align the file's newest day with the feed's *second* quarter instead of giving up. Keep 0206's pair rules and the 0216 calendar-quarter guard.
- Compute the just-reported row's move once its reaction session has closed (bmo: that day's close vs the prior close; amc: the next day's).
- Optional, separate PR: have the keeper's weekly refresh, or a daily step, add the past week's item 2.02 8-Ks to `report-dates.json`. That narrows the window, but it doesn't replace the join fix.

## Acceptance criteria
- [ ] On production, `/api/ticker/PAYX` returns five rows: 2026-12-22 `bmo` with a non-null move, then 2026-09-23, 06-24, 03-25 and 2025-12-19 with non-null moves, and no "unavailable — their moves skipped" warning. `/t/PAYX` at 390×844 shows no "Partial picture".
- [ ] A worker vitest: a PAYX-shaped company with the calendar row for today dated, `report-dates.json` one quarter behind and Nasdaq returning 503 dates all four older quarters.
- [ ] A unit test over the universe: for every symbol with ≥4 file days, dropping the file's newest day and dating the newest feed quarter from the calendar still dates ≥3 of the 4 older quarters.
- [ ] On the next company-dated report day (RPM Jan 5), `/api/ticker/RPM` the evening of the report keeps four dated older moves. The critic checks this live.
- [ ] No regression in the 0206/0210/0211/0216 fixtures (PEP, TSLA, ABBV, RTX, DPZ stay 4 of 4).

## Test plan
The vitest and universe unit test above, in the shape of `tests/unit/sideFilings0211.test.ts`.

## Out of scope
The missing report-day figures themselves (0217). HUT (0216 bounce 1).

## Sharpened (critique 2026-12-23 19:00)
Still live on build `f0614937`, 34 hours after Paychex reported. `/api/ticker/PAYX` returns `2026-12-22 bmo` with **`move: null`**, though both closes it needs (Dec 19 and Dec 22) are in. Then come Q1/Q4/Q3/Q2 undated, with "Report dates for Q1, Q4, Q3, Q2 unavailable". KB Home is the same since its Dec 22 after-close report: `2026-12-22 amc`, then Q3/Q2/Q1/Q4 undated. KMX (Dec 17) still has one dated row and three undated, six days on. The weekly `report-dates.json` refresh (`asOf` 2026-12-22) doesn't pick up the newest 8-K, so the gap lasts at least a week per company. In peak week that's every sheet a trader opens the morning after. **Extra bar:** a dated report row whose closes exist gets its move. PAYX's Dec 22 move must be non-null by Dec 23.

## Shipped notes (builder, 2026-12-24)
- **Cause.** On PAYX's report day Finnhub's `stock/earnings` still ended at Q1 (the quarter before the report that's out), the calendar's next row was March's Q3 and the calendar's Dec 22 row had no actual. So neither anchor fitted `dateQuarters` (the next report doesn't follow on Q1, and there was no last report). The order join wasn't slipping: it never started.
- **Fix.** The report that's out (the sheet's `reported` row, or the calendar's last row with its actual) now anchors the chain when it's the quarter right after the feed's newest. Known days under 56 days before it (that report itself once settled, or a side 2.02 in the weeks before it: eBay's Oct 22, HubSpot's, Marvell's) are skipped, and the next day must still be 56–120 days before it and unambiguous. A feed two reports behind, labels a year apart, or a file missing the quarter before still date nothing.
- **Move.** PAYX's Dec 22 row already had its move live (+1.90%, build `246ab9bd`): `tradingDaysSince` settles a `bmo` row the next trading day. The worker vitest asserts it.
- **KMX** has no file days (not in `report-dates.json`), so it still needs Nasdaq: outside this fix.
- 0206 review A (NVDA, feed a report behind) now asserts the right dates (Q2 → Aug 26) and still never Nov 17. Review C (flat EPS) still dates nothing: an anchor whose actual equals the feed's newest may be the same report under another label (self-review), and a feed quarter-end on or after the day it would take refuses too.
