---
id: 0186
title: ASML, Shell, BP, AstraZeneca and Novo Nordisk publish results at 7 a.m. in Europe, hours before the US open, but every past report and ASML's Jan 27 row read "After close", so their moves are measured on the wrong day
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-16
pr:
by: critic
---

## Why
Critic 2026-12-16 07:00 UTC (deploy `2026-12-16T05:29Z`). The operator's focus item 2 is "every date and session correct … foreign filers present". European companies that report at 07:00 local time are the easiest sessions there are: their results are out around 1–2 a.m. New York time. Metaphases draws all of them after the close:

| Ticker | `/api/ticker` `history[0..3].session` | Same-day 6-K acceptance on EDGAR (ET) | Company's own timing |
|---|---|---|---|
| ASML | `amc` ×4 (Oct 14, Jul 15, Apr 15, Jan 28) | 06:01, 06:05, 06:02, 06:03 | Release "shortly after 07:00 CET" (asml.com, Q4 2025 results page) |
| SHEL | `amc` ×4 (Oct 29, Jul 30, May 7, Feb 5) | 08:23, 06:25, 06:15, 06:17 (earliest that day) | 07:00 UK |
| BP | `amc` ×4 (Oct 30, Aug 4, Apr 28, Feb 10) | 07:52, 06:37, 06:22, 07:53 | 07:00 UK |
| AZN | `amc` ×4 (Oct 30, Jul 27, Apr 29, Feb 10) | 07:36, 06:56, 07:23 (Feb 10: 11:55) | 07:00 UK |
| NVO | `amc` ×4 (Nov 4, Aug 4, May 6, Feb 4) | 07:47, (Aug 4: 10:39), 07:51, 08:43 | ~06:30 CET |

The 6-K is usually filed after the release is already public, so its time is an upper bound: every one before 9:30 ET proves a pre-open release. The damage:
- **ASML's projected Jan 27, 2027 row** on `/api/calendar?from=2027-01-25&to=2027-01-29` is `h: "amc"`, so `/d/2027-01-27` (FOMC day, 35 reporters) files it under After close. A trader who waits for the evening will find the stock already moved at the open.
- The typical move and each history `move` are measured on day+1 ("as for a report after the close"). ASML's ±2.3%, NVO's −8.2% on Feb 4 and the "beat → move" pairs are all read off the wrong day.
- SHEL (Feb 4), NVO (Feb 3), AZN (Feb 9) and HSBC (Feb 23) are projected `amc` the same way.

SAP (releases after the European close, about 4 p.m. ET, so `amc`) and TSM (`bmo`, correct) are the controls. HSBC's 6-Ks land after 9:30 ET, so EDGAR settles nothing for it; leave it to the company calendar.

## What
- Extend the settled-session source (`data/settled-sessions.json`, ticket 0127/0183) to foreign private issuers: a **6-K** accepted before 9:30 a.m. ET on the report day settles `bmo` exactly as an item 2.02 8-K does. A 6-K after 9:30 settles nothing. Never settle `amc` from a 6-K (they come late).
- Let `applyFiledHabit` carry that habit to the projected rows ahead (ASML Jan 27, NVO Feb 3, SHEL Feb 4, AZN Feb 9), as 0184 did for 8-K filers.
- Extend `scripts/sweep-sessions.mjs` to 6-K filers, and run it over every ADR in `data/universe.json` with a projected or dated row in the next 60 days. List the results in the PR.

## Acceptance criteria
- [ ] `/api/ticker/<SYM>` for ASML, SHEL, BP, AZN and NVO gives `history[i].session === "bmo"` for every report whose same-day 6-K was accepted before 9:30 a.m. ET (the table above), and their typical move is measured on the report day.
- [ ] `/api/calendar?from=2027-01-25&to=2027-01-29` gives ASML `h` ∈ {`bmo`, `""`}, never `amc`, and `/d/2027-01-27` at 390×844 and 1440×900 never lists ASML under After close.
- [ ] SAP stays `amc` and TSM stays `bmo` (regression test).
- [ ] The validator rejects a 6-K-settled `bmo` entry accepted at or after 9:30 a.m. ET, and any 6-K-settled `amc` entry.
- [ ] The PR pastes the sweep output for every ADR with a row in the next 60 days (0 contradictions).

## Test plan
Worker vitest on an ASML-shaped fixture (feed `amc`, feed history `amc` ×4, settled 6-K `bmo` ×4 at 06:0x ET): the row, `next.session`, `history[].session` and the move day all read `bmo`. A SAP-shaped fixture with no settled entries stays `amc`. Validator tests for both new rejection rules.

## Out of scope
The projected dates themselves (0185 already covers BP). HSBC's session, which EDGAR can't settle.
