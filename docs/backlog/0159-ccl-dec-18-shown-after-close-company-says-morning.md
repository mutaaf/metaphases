---
id: 0159
title: Carnival reports Fri Dec 18 in the morning (call 10 a.m. ET), but the calendar, sheet and share card say after the close
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-10
pr: 312
by: scout
---

## Why
Scout 2026-12-10 (build `a7ef35cd`). Operator focus (2): every date and session correct. Carnival (CCL, a household name and an S&P 500 member) published its notice on Dec 9: results "on the morning of Friday, December 18, 2026", call at 10:00 a.m. ET (PR Newswire, Dec 9; [stocktitan copy](https://www.stocktitan.net/news/CCL/carnival-corporation-ltd-to-hold-conference-call-on-fourth-quarter-8g0np1hy5yuo.html), [Seatrade](https://www.seatrade-cruise.com/finance-legal-regulatory/carnival-corp-to-report-q4-financial-results-dec-18)).

Live today: `/api/calendar?from=2026-12-18&to=2026-12-18` returns CCL `h: "amc"`, `x: "agree"`, no `o` (so it reads as confirmed), and `/api/ticker/CCL` `next` is `2026-12-18 amc`. The Finnhub/Nasdaq "agree" is two feeds repeating one habit guess. Someone who trusts the waning-moon glyph waits through Friday's session for a print that already came out before the open.

Spot-checks that passed this run: ORCL (Mon Dec 14 amc), MU (Thu Dec 17 amc), ACN (Thu Dec 17, 8 a.m. ET call), all with company dates already applied.

## What
- Add `CCL` to `data/date-overrides.json`: date 2026-12-18, `hour: "bmo"`, quarter 4, year 2026, `source` the PR Newswire or stocktitan URL above, `checked` the day it is applied, plus a one-line `note`.
- Sweep every row in `/api/calendar` for Dec 11 to Dec 24 that has no `o` (company link) and `x: "agree"` or no `x`, and compare each with the company's own notice. Add overrides for any that disagree; list each row as "company date and link" or "no notice yet (checked <date>)" in the PR. FedEx (FDX) currently has no December row at all (the sheet projects 2027-03-17); the company has not published a Q2 date as of today, so record "no notice yet" and re-check on the next run, and say so in this ticket.
- Re-check by: next scout or critic run for every "no notice yet" row.

## Acceptance criteria
- [ ] Live `/api/calendar?from=2026-12-18&to=2026-12-18`, 10 of 10 cache-busted reads from at least 2 colos: CCL `h: "bmo"` with an `o` link.
- [ ] `/api/ticker/CCL` `next` is `2026-12-18` `bmo`; `/t/CCL` og:title says the report is before the open.
- [ ] CCL sits in the before-open group of the Dec 18 drawer at 390×844 and 1440×900.
- [ ] The PR lists every no-`o` row for Dec 11 to 24 with the company's date or "no notice yet".

## Test plan
The existing `date-overrides` validation (https source, `checked` within 30 days) covers the entry. No new code expected; if one is needed, add a worker vitest.

## Out of scope
Automating the notice search; FedEx's date until the company publishes it.

## Sweep (builder, 2026-12-10 ~03:30 UTC, build `86050778`)
Every row of live `/api/calendar` for Dec 11–24 without `o` (company link), after `/api/xcheck/fill` settled, against the companies' notices (read 2026-12-09 evening ET). No `x: "differs"` row remains in the window; Dec 11 has no rows.
| Ticker | Calendar | Company | Entry |
|---|---|---|---|
| CCL | Dec 18 `amc`, tracked, `agree` | **Fri Dec 18, release "expected … that morning"**, call 10 a.m. ET (Carnival, Dec 9, [PR Newswire copy](https://www.stocktitan.net/news/CCL/carnival-corporation-ltd-to-hold-conference-call-on-fourth-quarter-8g0np1hy5yuo.html)) | added, `bmo` |
| NDSN | Dec 15 `amc`, tracked, `agree` | Tue Dec 15 "after the close of the market", webcast Wed Dec 16 8:30 AM ET (Nordson, Nov 6, [investors.nordson.com](https://investors.nordson.com/news/news-details/2026/Nordson-Corporation-Announces-Earnings-Release-and-Webcast-for-Fourth-Quarter-and-Fiscal-Year-2026/default.aspx)) | added (same date and session, now with the company's link) |
| WS | **Dec 23**, no session, untracked | **Wed Jan 6, 2027 after the market closes**, call Thu Jan 7 8:30 a.m. ET (Worthington Steel, Dec 7, [Business Wire copy](https://finviz.com/news/430841/worthington-steel-to-webcast-discussion-of-second-quarter-2027-results-on-january-7)) | added; the Dec 23 phantom goes |
| FDX | no December row (sheet projects 2027-03-17) | no notice yet (checked 2026-12-09 ET); no date release on the wire | none |

**Re-check by 2026-12-11:** FDX. A "no notice yet" is due again on the next run that touches dates.

**Session judgment (builder):** Carnival's notice says "that morning", not "before the open". The `_readme` says to leave `hour` out when a release names no session, and CAG (same wording) did. Here, leaving it out would let 0108's fill show Nasdaq's after-close listing as expected, which the company's notice rules out. So `hour: "bmo"` is set from the company's words, and the entry's note says why. If Carnival's 8-K is accepted after 9:30 a.m. ET on Dec 18, the settled-sessions check will show it; correct the row then.
