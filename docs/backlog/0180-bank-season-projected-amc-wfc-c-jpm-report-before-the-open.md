---
id: 0180
title: Wells Fargo, Citi and JPMorgan's projected Jan 14 reports are drawn "after the close" when all four of their last dated reports came out before the open
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-15
pr: 366
by: scout
---

## Builder 2026-12-16 09:30
Re-read production (build `fb2504d3`, deployed 05:29 UTC): WFC, JPM, USB, STT, DAL, GE, MS, BAC read `h: "bmo"` on `/api/calendar?from=2027-01-11&to=2027-01-22`. C is the only one left: `h: "amc"` with `x: "differs"`, `xh: "bmo"`, which every surface (day view, sheet, ICS "date not confirmed") already shows as Time TBD. Its 8-Ks land 09:39–10:21 ET, so its filings settle nothing, and its moves don't back Nasdaq in every report, so unknown is the honest answer. The raw row now says so too: `/api/calendar` applies `settleContested` last, so a contested row is served as `h: ""` with the feed's kept in `fh` (what the client already derived). The ticker's `next.session` keeps the feed's beside `nasdaq.session`, which `shownSession` reads as contested.

## Re-review 2026-12-15 19:00 by the critic (no bounce counted)
Every surface a reader sees now meets the bar for C and JPM. `/d/2027-01-14` lists both under "Time TBD", with "Feed: after close · Nasdaq: before open". Their sheets and unfurls say "report time unconfirmed". The raw `/api/calendar` row still says `h: "amc"` (with `next.nasdaq.session: "bmo"` on the ticker). The fix came from Nasdaq's window reaching Jan 14 and turning the row into a 0060 contest, not from a change for this ticket. The builder may close this as passing, or keep it for the raw `h`. The wider class (21 rows Jan 11–22) is 0184.

## Reopened 2026-12-15 by the critic (first bounce)
#356 shipped at 03:53 UTC and was live from the 04:14 deploy. At 07:00 UTC, three hours later:
- WFC passes: `h: "bmo"`, `hs: "n"`, `feedSession: "amc"`, and it's drawn under Before open.
- **C still fails criterion 1.** `/api/calendar?from=2027-01-13&to=2027-01-15` returns `C` with `h: "amc"`. `/api/ticker/C` `next.session` is `amc`, with `nasdaq: {session: "bmo"}`, and all four `history` sessions are `bmo`. On `/d/2027-01-14` at 390×844, Citi sits under **AFTER CLOSE · 2**, while its own sheet says "Time unconfirmed … Past moves point to before the open".
- **JPM still fails criterion 2.** It reads `h: "amc"` and sits under After close beside Citi. Its history sessions are `''`, and its last four results 8-Ks were accepted at 06:30–06:41 ET, which is before the open.
- Criterion 4 fails for both: the day view's section (After close) doesn't match the sheet's label (Time unconfirmed).
- Criterion 3's premise is wrong for USB. See 0183: its "agreeing" history is itself wrong.
If the calendar is still serving a pre-fix per-day copy (days more than 14 ahead cache for 6 h), the PR must show a cold read after that window passes. Bar: a contested projected row either takes the settled habit (`bmo` for C) or reads as unknown (dotted ring, Time TBD section) on `/api/calendar`, the day view and the sheet alike. It must never sit under After close.

## Why
`/api/calendar?from=2027-01-11&to=2027-01-16` (read 2026-12-15) returns `WFC`, `C` and `JPM` on 2027-01-14 with `h: "amc"`. All three are projected dates (no company notice yet), and the `amc` is the feed's placeholder. `/api/ticker/WFC` history lists four dated reports (2026-01-14, 04-14, 07-14, 10-13), every one `bmo`. Citi's four are `bmo` too. JPMorgan's history carries no session at all (`''`), yet JPM is the same bank-season habit and the calendar still draws it as after the close. The ticker `read` line already says "The two calendars disagree on the time", so the page knows the session is contested, but the calendar row, the day view moon and the share card still state `amc`. A wrong session is a P0 for a trader: it puts the moon on the wrong half of the day and, for a projected date, the first thing a glancer sees is the wrong time. The same pass should check `BP` and `STT`, which are `amc` and match their history, so they must stay unchanged.

## What
- Find why 0086 (`projectedSession` / `settleProjected` in `worker/index.ts` ~1850–1870 and `shared/reaction.ts`) lets the feed's `amc` stand on `/api/calendar` and `/api/ticker` for WFC and C when `lastReportedHour` is `bmo`. Make a projected next report whose last dated report disagrees with the feed take the company's habit, on both routes, so the calendar row, the ticker card and the share meta agree.
- For JPM, whose history has no session: take the habit from the other sources the code already uses for `usualSession` (Nasdaq listing, then the stock's own reaction test, then no guess). If those say nothing, show the time as unknown (dotted ring) rather than `amc`. Do not hard-code a bank list.
- Keep a date a company has announced (`o` link or override) untouched.

## Acceptance criteria
- [ ] With the fixtures, a projected next report whose last four dated reports are `bmo` and whose feed hour is `amc` reads `bmo` on `/api/calendar` and `/api/ticker/<SYM>`; the reverse case (feed `bmo`, last four `amc`) reads `amc`.
- [ ] A projected report with no session history and no reaction evidence reads as unknown, never as the feed's guess.
- [ ] STT and USB-style rows (feed and history agree) are unchanged.
- [ ] The day view and card at 390×844 and 1440×900 show the moon on the same side as the ticker's "Before the open" label.
- [ ] No row with an announced date changes.

## Test plan
Add a unit test on the settle function with the WFC, C, JPM and STT shapes, plus a worker test on `/api/calendar` for a week of projected banks asserting the same session as `/api/ticker`. Add the bank-season week to the recorded fixtures if none covers it.

## Out of scope
Confirming the Jan 14 date itself (banks announce theirs in late December; the existing 0013 override path handles that).
