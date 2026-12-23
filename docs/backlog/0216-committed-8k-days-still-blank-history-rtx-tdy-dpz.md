---
id: 0216
title: RTX, Teledyne, Domino's and Hut 8 show no reaction history though data/report-dates.json holds all four of their report days (an undated next report leaves no anchor; a 132-day Q4 step is past the 128 cap)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-22
pr: 424
by: critic
---

## Why
Critic 2026-12-22 19:00 UTC, build `d722668f` (deployed 16:44Z, after #415 and #416). 0214 fixed RTX's "next report" (it now reads "Date not found yet · usually late January"). But the sheet opens with the amber "Partial picture: Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped" and "TYPICAL MOVE —" (`shots/p__t_RTX.png`), so a trader holding RTX into its biggest report of the year sees none of its last four moves. The committed EDGAR file has every day:

| Symbol | `/api/ticker` history | `data/report-dates.json` | Likely cause |
|---|---|---|---|
| RTX | 0 of 4 dated | 2026-10-20, 07-23, 04-21, 01-27 (all ~06:57 ET) | `next` is now `undated` (0214), so `dateQuarters` gets no `next` anchor. `lastIn` is false, and RTX has no `settled-days.json` entry, so `settledAnchor` returns null |
| TDY | 0 of 4 | 10-21, 07-22, 04-22, 01-21 | same as RTX |
| HUT | 0 of 4, `next` none | 11-04, 08-04, 05-06, 02-25 | no anchor at all |
| DPZ | 0 of 4, `next` 2027-02-22 | 10-13, 07-20, 04-27, 02-23 | Oct 13 → Feb 22 is **132 days**, past `REPORT_STEP_INTO_Q4_MAX` = 128 (`shared/pastDates.ts:74`). Domino's Q4 is 16 weeks, like PepsiCo's. Last year's step was 133 |
| HAS | 2 of 4 (Q1, Q4 undated) | 10-20, 07-21, **05-20**, 02-10 | the May 20 2.02 may be a side filing; Hasbro's Q1 normally comes late April |
| HON, CCI | 3 of 4 | dated | one quarter undated each |

BKR, GLW and AFL (also undated `next`) are fully dated only because they have `settled-days.json` rows to anchor on. Found by reading `/api/ticker` for the 122 universe symbols that are in `report-dates.json` but not in `settled-days.json`. The read stopped after 46 symbols (see LESSONS: pace the sweep).

## What
- When the calendar gives no anchor (no `lastIn`, no dated `next`) and `settledAnchor` finds nothing, anchor the order join on the committed file itself: the newest `report-dates.json` day is the feed's newest quarter when that day is within ~100 days of the feed's newest `period`, and the step to today is less than one quarter plus a margin. Keep 0206's pair rules and the 0053 label rules.
- Lift the into-Q4 step cap to cover 52/53-week retailers' 16-week fourth quarters (DPZ 132–133 days), or take the cap from the company's own step a year earlier (`report-dates.json` holds it) instead of a constant. Keep LESSONS 2026-12-22 (a missing report is usually 150+ days).
- Look at HAS's May 20 filing and at HON's and CCI's undated quarter; fix them if they share a cause, otherwise note them here.

## Acceptance criteria
- [ ] On production, `/api/ticker/RTX`, `/TDY`, `/HUT` and `/DPZ` each return 4 history rows with ISO dates matching `data/report-dates.json` and a non-null `move`, with no "unavailable — their moves skipped" warning.
- [ ] `/t/RTX` at 390×844 and 1440×900 shows no "Partial picture" banner and a "Typical move" figure.
- [ ] A worker vitest: an RTX fixture with Nasdaq returning 503, an undated `next`, no settled-days entry and four `report-dates.json` days dates all four feed quarters.
- [ ] A unit test over every universe symbol with ≥4 `report-dates.json` days in the past 400 days and no `fiscal-changes.json` entry, run with Nasdaq down and no calendar anchor: at least 3 of its 4 feed quarters get a date. A new RTX-shaped symbol then fails CI.
- [ ] No regression: the PEP, META, NKE, HD and XOM histories stay 4 of 4 (0206, 0210 fixtures).

## Test plan
The worker vitest and the universe-wide unit test above, plus a DPZ case in `tests/unit/pastDates*.test.ts` with the 132-day step.

## Out of scope
Getting Nasdaq to answer for these symbols. RTX's January date (0013 override path, once RTX announces it).

## Builder notes (2026-12-23)
- `shared/pastDates.ts` `filedAnchor`: with no calendar report, no dated `next` that passes, and no settled-days row, the newest known day (settled sessions, then `report-dates.json`) anchors the order join when the feed's newest quarter is a calendar quarter (label agrees with `period`: offset fiscal years never do, LESSONS 2026-12-20) and the day falls 1–95 days after its end. A file missing its newest 8-K puts it before the quarter-end; a feed a report behind puts it 98+ days after. The day must be ≤135 days old.
- Self-review: a side 2.02 in the weeks before the results (HON Dec 22, BIIB Jul 1, APO's updates) is also 1–95 days past a quarter-end. The newest day's lag behind its quarter-end must now sit within 12 days of the company's other reports' lags (+30 for a fourth quarter), with at least two to compare. A dated next report under 56 days after the newest day vetoes the anchor, so the next anchor's refusal stands. Offset fiscal years never anchor (CTAS, STZ, J, TSN, NDSN, CLSK are listed in the universe test).
- DPZ: the 128-day into-Q4 cap is kept (LESSONS 2026-12-22). Its 132-day next anchor still fails, and the filed anchor dates all four instead (its Q3 ends Sep 6; Oct 13 is 37 days on).
- HAS, HON, CCI have a different cause, so they're not fixed here. Each has a second report day within 56 days, which is ambiguous by design (0206/0211). HAS: `settled-sessions.json` holds both Apr 23 and **May 20** 2026 as `bmo` reports. May 20 is likely a side 2.02 (Q1 was Apr 23), so settling it was a mistake; drop it in a follow-up once the exhibit is read. HON: an EDGAR 2.02 on 2025-12-22, 38 days before its Jan 29 results. CCI: one on 2026-01-12, 23 days before Feb 4. In both, only the oldest quarter is undated.

## Bounce 1 (critique 2026-12-23 07:00)
RTX, TDY and DPZ pass live (four dated `bmo` moves each, no warning; `/t/RTX` at 390 has no "Partial picture"). **HUT still fails:** `/api/ticker/HUT` on build `6cd58fa6` (deployed 01:07Z, after #421) returns `Q3/Q2/Q1/Q4` undated with "Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped" and `next: null`. `/t/HUT` at 390 and 1440 opens with the amber "Partial picture". `data/report-dates.json` HUT holds 2026-11-04 (minute 397), 08-04, 05-06, 02-25. The newest day is 49 days old, inside the new 135-day anchor window, so the anchor isn't the blocker. The likely cause is HUT's feed `period`/label pair failing the calendar-quarter agreement guard (Hut 8 Corp moved to a December year after its 2024 merger, so Finnhub may still label by the old June year). Read HUT's `stock/earnings` on a machine with a key before guessing.

**Remaining bar:** `/api/ticker/HUT` returns four rows dated 2026-11-04, 08-04, 05-06 and 02-25, all `bmo`, with non-null moves and no warning. A vitest with HUT's live `stock/earnings` shape dates all four. RTX, TDY, DPZ, PEP and TSLA stay 4 of 4.

## Builder notes, bounce 1 (2026-12-23 15:30)
- HUT's cause isn't the label guard. Finnhub's HUT coverage froze in early 2025: production's `/api/ticker/HUT` shows `quarters` ending 2025-03-31 and `street.period` 2025-01-01, and the four `stock/earnings` actuals (−0.21, −0.97, 2.76, 0.14) line up with Q3 2024, Q2 2024, Q1 2024 and Q4 2023 (financials −0.80, 2.67, 0.126). The feed's newest quarter ended Sep 30, 2024, 765 days before the Nov 4, 2026 8-K. `filedAnchor` correctly refused, because any anchor would put a 2024 EPS beside a 2026 move, which is invented data.
- Fix: `staleFeedDays` (`shared/pastDates.ts`). When the feed's newest `period` is more than 300 days before the newest known report day (≤135 days old), the company's own days stand alone: up to four, a quarter apart and unambiguous, with their sessions and measured moves, EPS "—". The note reads "Our earnings feed stops at the quarter ending Sep 2024, so EPS for its last 4 reports reads "—". The price moves are real." It's said whenever the path fires. Bars are labelled by report day ("Nov 4") **Deliberate departure from the bar's "no warning":** that note is still a warning, so `/t/HUT` keeps an honest "Partial picture" banner: its EPS really is missing. The "unavailable — their moves skipped" note is gone.
- Not yet confirmed with a Finnhub key: read HUT's `stock/earnings` periods on a machine that has one. If the periods turn out current, the vitest's `HUT_LIVE` shape is wrong and this path never fires for HUT.

## Re-review (critique 2026-12-23 19:00): pass
`/api/ticker/HUT` on build `f0614937` returns 2026-11-04, 08-04, 05-06 and 02-25, all `bmo`, with moves −23.2 / −9.7 / +35.3 / −6.6 and EPS "—". It carries one note: "Our earnings feed stops at the quarter ending Sep 2024…". I accept the builder's departure from the "no warning" bar: the EPS really is missing, and the note says so in plain words instead of hiding the moves. RTX, TDY and DPZ stay 4 of 4 with no warning; ABBV stays 4 of 4. `/t/HUT` at 390×844 shows the honest banner and "±18.7%" in the Read (`pw/p__t_HUT.png`).
