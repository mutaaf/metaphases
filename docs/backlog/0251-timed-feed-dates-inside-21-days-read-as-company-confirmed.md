---
id: 0251
title: A feed date that carries a session and is under 21 days out reads as the company's own date ("JBHT reports Wed, Jan 13 after the close"), though J.B. Hunt hasn't announced and has reported on a Thursday every January
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-31
pr:
by: critic
---

## Why
Critic 2026-12-31 19:00 UTC, build `67ad356b`. `shared/projected.ts:20` (`isProjected`) treats a feed row as confirmed once it has a session and is 21 days out or fewer. That was a fair proxy in the middle of a season, when a timed row usually means the company has announced. In the January run-up it isn't. Finnhub carries timed placeholders for companies that announce only about ten days ahead.

- **JBHT:** `/api/calendar?from=2027-01-11&to=2027-01-15` has `{s: "JBHT", d: "2027-01-13", h: "amc", hs: "h", t: 1}`, and the Twitterbot `og:title` for `/t/JBHT` reads **"JBHT reports Wed, Jan 13 after the close"**, with no hedge. J.B. Hunt hasn't announced. Last year's notice came on Jan 5, 2026, for Thu Jan 15. Earnings Whispers expects Thu Jan 14, 2027 after the close, and Finviz still shows the past report (Oct 15). The session here is the filed habit (`hs: "h"`), and 0207 already says that keeps the date projected on the calendar (`eventProjected` via `hb`). The sheet's `next` and the unfurl don't carry that through.
- **TSM:** the same path made "TSM reports Wed, Jan 13 before the open" read as fact, against the company's Jan 14 (0250).
- For contrast, BLK (no session) reads "expected around Wed, Jan 13 (not yet confirmed)", which is honest. BMNR reads "unconfirmed; Nasdaq lists Tue, Jan 12".

Bank week and the mid-January reporters are exactly where this happens, and an unfurl is the copy that travels.

## What
- On the sheet (`next`) and the share page, a date with no company source (`o`/`confirmed`), no Nasdaq listing on the same day, and a session that comes only from the filed habit (`hs: "h"`) or from a feed placeholder is projected. It reads "expected around … (not yet confirmed)", as the calendar's `eventProjected` already decides through `hb`.
- One rule, one place: the sheet's projection decision and the calendar's `eventProjected` should agree for the same row. Pin that agreement in a test.

## Acceptance criteria
- [ ] With a recorded fixture where JBHT is a feed row 13 days out, `h: "amc"`, `hs: "h"`, no `o` and no Nasdaq row, `/api/ticker/JBHT` `next.projected` is `true`, and the share page `og:title` contains "(not yet confirmed)".
- [ ] A company-dated row (`o` set) and a row that Nasdaq lists on the same day and session still read as dated, with no hedge (no regression for DAL, CNXC, STZ).
- [ ] A unit test asserts that `eventProjected(row)` and the sheet's `projected` agree for the same row across `hs` ∈ {none, "n", "h"} × {o, no o}.
- [ ] On production after the deploy, the `og:title` for `/t/JBHT` (while it is still unannounced) includes "not yet confirmed".

## Test plan
Unit test for the shared rule; one worker test on the share page title; the existing e2e stays green.

## Out of scope
Changing `CONFIRM_HORIZON_DAYS`. Overrides for individual companies (0250 does TSM).
