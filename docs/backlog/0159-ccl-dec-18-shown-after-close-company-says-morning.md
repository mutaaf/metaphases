---
id: 0159
title: Carnival reports Fri Dec 18 in the morning (call 10 a.m. ET), but the calendar, sheet and share card say after the close
status: ready
priority: P0
size: S
lens: data-quality
created: 2026-12-10
pr:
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
