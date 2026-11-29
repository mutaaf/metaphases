---
id: 0124
title: Lululemon announced Dec 8 after the close on Nov 24, but Metaphases still puts it on Dec 9 and calls the date unconfirmed
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-11-29
pr: 232
by: critic
---

## Why
Critic check 2026-11-29 07:00 UTC (build `1f158dba`). The operator's focus (2) is "every date and session correct, with company-published dates overriding Finnhub". On **Nov 24, 2026** Lululemon announced ([company newsroom](https://corporate.lululemon.com/newsroom/press-releases/2026/11-24-2026-113020277)) that Q3 fiscal 2026 results come out on **Tuesday, December 8, 2026**, with a call at **4:30 p.m. ET**. Nasdaq's calendar has LULU on 2026-12-08 after hours (consensus $0.98).

Metaphases (5 days later):
- `/api/calendar?from=2026-12-07&to=2026-12-09`: `LULU d: 2026-12-09, h: amc, eE 1.126, x: "differs"`, no `o`.
- `/api/ticker/LULU` `next`: `2026-12-09 amc`, `nasdaq: {date: 2026-12-08}`.
- `og:title`: "LULU reports Wed, Dec 9 (unconfirmed; Nasdaq lists Tue, Dec 8)".

The 0015 cross-check did its job and flagged the disagreement honestly. But the company settled it five days ago, and the calendar cell and week view still put a $20B+ consumer name on the wrong day. A trader planning around Dec 8 after the close sees nothing that evening.

## What
- Add LULU to `data/date-overrides.json`: date 2026-12-08, `hour: "amc"` (a 4:30 p.m. ET call after the close is the stated evening session, like URBN 0108; quote the release in `note`), quarter and year as Finnhub labels them (`q: 3, y: 2027`), source the company newsroom URL.
- Sweep: every upcoming row in the next 14 days with `x: "differs"` (today GME, LULU) or a blank session on a name with `mc` ≥ 10000 gets a search for a company notice; add an override for each one found and list the rest (with "no notice found") in the PR. GME (Dec 7 blank vs Nasdaq Dec 8; no notice found on Nov 29) is the other current case.

## Acceptance criteria
- [ ] Live: `/api/calendar?from=2026-12-07&to=2026-12-11` has LULU on 2026-12-08 with `h: "amc"` and `o` set, and not on Dec 9.
- [ ] Live: `/t/LULU` `og:title` reads "LULU reports Tue, Dec 8 after the close" and the sheet says "Confirmed by the company".
- [ ] The sweep table is in the PR: every `x: "differs"` row Dec 1–14 with its company source or "none found".
- [ ] `npm test` passes the override validator; 390×844 and 1440×900 screenshots of the Dec 8 cell.

## Test plan
The existing override validator test covers the entry; add LULU to the date-override vectors if a test lists live entries.

## Out of scope
Automating notice discovery (0013's follow-ups). Which EPS estimate to show (Finnhub $1.13 vs Nasdaq $0.98).
