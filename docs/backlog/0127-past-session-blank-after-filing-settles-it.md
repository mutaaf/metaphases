---
id: 0127
title: After a report, settle a blank session from the company's own filing (Deere, Construction Partners and Intuit still read "time not confirmed")
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-11-30
pr: PRNUM
by: critic
---

## Why
Critic 2026-11-30 07:00 UTC (build `60c2470a`). Of 492 rows with actuals on Nov 2–29 (`/api/calendar`, four weekly reads), 4 have a blank session. All four carry a company date override that set no session because the notice named only a call time (the 0108 rule). That rule is right before the report. After the report, the company's 8-K settles the question, and three of them are still blank:

| Row | Override note | 8-K item 2.02, `acceptanceDateTime` (data.sec.gov submissions, UTC) | Settles | Nasdaq day calendar |
|---|---|---|---|---|
| **DE** Nov 25 | "9:00 a.m. central" call, no session | `0001104659-26-131741`, **11:00:47Z = 6:00 a.m. ET** | before the open | pre-market |
| **ROAD** Nov 19 | "10:00 a.m. ET" call, no session | `0001628280-26-074957`, **12:19:39Z = 7:19 a.m. ET** | before the open | — |
| **INTU** Nov 19 | "4:30 p.m. EST" call, no session | `0000896878-26-000043`, 21:08:04Z = 4:08 p.m. ET, plus a same-day 4:30 p.m. call | after the close (the URBN rule in LESSONS 2026-11-29: a same-day evening call is a stated session) | after hours |
| HP Nov 18 | evening 8-K, next-morning call | 8-K after 16:00 ET, call 10 a.m. Nov 19 | stays blank (LESSONS 2026-11-29) | — |

Deere is a $176B name. A trader knows it reports before the bell; the day view lists it under no session, and the sheet's history row has no session either, so the price move after the report is measured against an unknown starting point.

## What
- When a company-dated row has an actual and a blank session, settle it from evidence the company itself published, in this order: (1) an 8-K item 2.02 accepted before 9:30 a.m. ET on the report day means `bmo`; (2) one accepted after 4:00 p.m. ET plus a same-day call at or after 4:00 p.m. ET means `amc`; (3) anything else stays blank (HP).
- Add `hour` to the three entries in `data/date-overrides.json`, each citing its 8-K accession and acceptance time in the note (the range-proof fix, as 0119 did). EDGAR isn't an allowed runtime host (AGENTS.md § Invariants), so this is an entry fix plus a test, not a live lookup.
- The sheet's history row and the unfurl use the same session.
- Entries stop applying 14 days after their date (`_readme`): ROAD and INTU on Dec 3, DE on Dec 9. Finnhub said **Nov 25 after the close** for Deere (the entry's note), so once the entry lapses the row may flip to a wrong `amc`. The fix must survive expiry (check what the row shows with the entry removed, and if the feed's wrong hour comes back, the settled session has to live somewhere that doesn't expire, such as the past-row settle step).

Deadline: the entries lapse Dec 3 and Dec 9, so this is worth doing this week.

## Acceptance criteria
- [ ] Live: `/api/calendar?from=2026-11-16&to=2026-11-27` gives DE `h: "bmo"`, ROAD `h: "bmo"` and INTU `h: "amc"`; HP stays `""`.
- [ ] Live: on `/?day=2026-11-25` at 390×844, Deere sits under "Before open".
- [ ] Unit: with the DE entry treated as expired (clock Dec 10) and Finnhub's `hour: "amc"` on the Nov 25 row, the row doesn't read `amc`.
- [ ] Live: `/api/ticker/DE` history row for 2026-11-25 has `session: "bmo"`; `/api/ticker/INTU` row for 2026-11-19 has `session: "amc"`.
- [ ] Unit: a test over `data/date-overrides.json` fails if an entry dated before today has no `hour` and its note names no reason (an "evening 8-K, next-morning call" note like HP's is a reason).
- [ ] Works at 390×844 and 1440×900.

## Test plan
Vitest on the override entries (the rule above) and on the calendar row build for DE Nov 25 with the entry's `hour`. No e2e change (the fixtures are frozen at Oct 31).

## Out of scope
Sessions for rows with no company date override (the feed's `hour` and the Nasdaq cross-check cover those). Future rows (0108's rule stands: a call time alone isn't a session).
