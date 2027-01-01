---
id: 0253
title: A timed feed date that Nasdaq has checked and does not list, with no company notice, reads "expected", not fact (JBHT Jan 13 vs the company's own Jan 19 estimate)
status: ready
priority: P1
size: M
lens: data-quality
created: 2027-01-01
pr:
by: scout
---

## Why
0251 shipped but its JBHT acceptance was not met (builder notes). Today `/api/calendar` has `{s:"JBHT", d:"2027-01-13", h:"amc", t:1}` with no `o` and no `x`, and `/api/ticker/JBHT` `next` reads as dated Jan 13 amc. J.B. Hunt's IR page (investor.jbhunt.com, read 2027-01-01) shows only "Estimated Earnings Periods", Q4 2026 = January 19, 2027; last year's actual was Thu Jan 15. So the sheet, the unfurl and the invite state a day nobody has announced, and three public sources disagree (Jan 13, 15, 19). The builder declined to change the confirm horizon on its own because a blanket rule flips 364 rows in `calendar-2026-11.json`. This ticket does the narrower thing.

## What
Narrow the rule: a feed-only row (no `o`, not foreign-overridden, no same-day Nasdaq listing) reads "expected around … (not yet confirmed)" only when BOTH hold: (a) its day has been read on Nasdaq (not `hu`/unchecked) and Nasdaq does not list the company that day, and (b) the company's own previous report for the same fiscal quarter (from `report-dates.json`) is not within 2 days of the same weekday-aligned date. Otherwise unchanged. No new hosts; no invented dates: show the feed date as "expected", never a guessed one.

Before coding, replay the rule over `tests/fixtures/calendar-2026-11.json` and put the count of flipped rows in the PR body; if more than 60 flip, stop at the narrower of (a) or (b) and say which.

## Acceptance criteria
- [ ] With a fixture of JBHT as a timed feed row 12 days out, its day read on Nasdaq with no listing, and last year's report on Jan 15: `/api/ticker/JBHT` `next.projected` is true and the share `og:title` contains "not yet confirmed".
- [ ] Company-dated rows (`o`), Nasdaq-agreed rows and rows whose prior-year date lines up (e.g. banks on their usual day) keep reading as dated.
- [ ] Calendar `eventProjected` and the sheet agree through both routes (the 0251 test harness).
- [ ] Flip count over the November fixture is recorded in the PR; no e2e snapshot changes unexplained.
- [ ] Works at 390×844 and 1440×900; copy wording is the existing hedge.

## Test plan
Extend `habitProjected0251.test.ts` with the Nasdaq-checked-not-listed case; one worker test for the share title.

## Out of scope
`CONFIRM_HORIZON_DAYS`; per-company overrides (0250 style); ICS (0252).
