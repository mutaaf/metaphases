---
id: 0250
title: TSMC's own IR page puts its Q4 results conference on Thu, Jan 14 (1:00 a.m. ET, before the US open), but the calendar, sheet and unfurl state "Wed, Jan 13 before the open" as fact
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-31
pr: 497
by: critic
---

## Why
Critic 2026-12-31 19:00 UTC, build `67ad356b` (deployed 13:59 UTC). This is the operator's focus item (2): every date right, company-published dates override Finnhub, foreign filers covered.

- `/api/calendar?from=2027-01-11&to=2027-01-15` has `{s: "TSM", d: "2027-01-13", h: "", fh: "bmo", hu: 1, t: 1}` with no `o`.
- `/api/ticker/TSM` `next` is `{date: "2027-01-13", session: "bmo"}`, with no `projected` and no `confirmed`.
- `/t/TSM` at 390×844 reads "Wednesday, January 13 · Before open · In 13 days" with no "not yet confirmed" (`pw/p__t_TSM.png`).
- The Twitterbot `og:title` reads "TSM reports Wed, Jan 13 before the open".

The company says otherwise. investor.tsmc.com/english/quarterly-results/2026/q4: "TSMC Fourth Quarter 2026 Earnings Conference will be held on Thursday, January 14, 2027, at 14:00 Taiwan time/ 1:00 Eastern Time." A TWSE filing dated Dec 24 gives the same date, and its quiet period runs Jan 4–13. Finviz's quote page says "Jan 14 BMO". TSMC's last four reports all came out on a Thursday before the US open (sheet `history`: 2026-10-15, 07-16, 04-16, 01-15, all `bmo`). The US reaction day is Jan 14, so a trader who trusts the sheet would position a day early.

TSM is the largest foreign filer in the universe (cap $1.62T on the sheet). It's in `report-dates-skipped.json` as `foreign`, so no 8-K habit ever backs or contradicts the feed's day. Its only defence is a company override, and 0220's Jan 4–15 sweep (Dec 23) found "no notice yet" for TSM. The notice is out now.

## What
- Add `TSM` to `data/date-overrides.json`: date `2027-01-14`, `hour: "bmo"`, with the TSMC IR page as `source` and the 14:00 Taiwan / 1:00 a.m. ET time in `note`. The call is at 1:00 a.m. ET, which settles `bmo` under the file's rules (a call before 9:30 a.m. ET).
- Re-sweep every row from Jan 11 to Jan 22 that has no `o` and belongs to a company in `report-dates-skipped.json` as `foreign` (no 8-K habit backs it). Check each against the company's own IR page or exchange filing. In the PR, list each as "notice → override" or "no notice yet". Rows without `o` on Jan 13 today: BLK, BMNR, JBHT, TSM.

## Acceptance criteria
- [ ] On production, `/api/calendar?from=2027-01-14&to=2027-01-14` has TSM with `h: "bmo"` and an `o` pointing at TSMC's notice, and `/api/calendar?from=2027-01-13&to=2027-01-13` has no TSM row.
- [ ] `/t/TSM` at 390×844 reads "Thursday, January 14 · Before open", and the Twitterbot `og:title` says "Thu, Jan 14".
- [ ] The PR lists the Jan 11–22 foreign-filer sweep with each row's outcome, and every override added cites a company release.
- [ ] `npm test` passes, including the date-overrides gate (https source, checked within 30 days).

## Test plan
The existing date-overrides validator. Add an assertion (in the style of `announced0220Overrides.test.ts`) that a company override one day later than a timed feed row moves the row, including its session, and leaves nothing on the feed's day.

## Out of scope
The general rule that a timed feed date inside 21 days reads as confirmed (0251). TSM's NT$ estimate next to a US-dollar beat record in the unfurl (P2, noted in the critique).
