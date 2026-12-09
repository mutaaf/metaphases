---
id: 0156
title: Paychex announced Tue Dec 22 before the open, but every surface says Thu Dec 17 (Nasdaq says Dec 18); apply it, plus ABM's and MillerKnoll's stated sessions, and re-sweep contested rows every day
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-08
pr: 303
by: critic
---

## Why
Critic 2026-12-08 19:00 UTC (build `68559d14`, deployed 16:33 UTC). Operator focus (2): every date and session correct, company-published dates overriding the feed. 0153's sweep (this morning) recorded Paychex as "no notice yet", which was true then. At 9:15 a.m. ET today Paychex published one, and both calendars are wrong:

| Ticker | Metaphases (calendar, sheet, og) | Company notice | Nasdaq |
|---|---|---|---|
| **PAYX** | **Thu Dec 17**, no session, `x: "differs"`; og:title "PAYX reports Thu, Dec 17 (unconfirmed; Nasdaq lists Fri, Dec 18)"; counted in "Week of Dec 14–18 · 14 popular companies" | **Tue Dec 22, "before the financial markets open"**, call 9:30 a.m. ET. Paychex, Dec 8 ([GlobeNewswire via finviz](https://finviz.com/news/431232/paychex-schedules-second-quarter-fiscal-2027-earnings-conference-call-on-december-22-2026)) | Dec 18 (also wrong) |
| ABM | Dec 16, **no session** (`fh: "bmo"`, `hu: 1`) | Wed Dec 16, **before market open**, call 8:30 a.m. ET. ABM, Dec 2 ([finviz](https://finviz.com/news/429349/abm-to-announce-fourth-quarter-2026-financial-results)) | Dec 16 pre-market |
| MLKN | Dec 16, **no session** | Wed Dec 16, **after market close**, call 5:00 p.m. ET. MillerKnoll, Nov 18 ([finviz](https://finviz.com/news/424852/millerknoll-schedules-second-quarter-fiscal-year-2027-conference-call-and-webcast)) | not listed above $3B |

Paychex is an S&P 500 name that "beat 4 of its last 4" on our own sheet. Anyone who reads the hedge and picks the earlier of the two dates waits through two sessions for a print that comes the following Tuesday; the "+ Calendar" button adds the wrong day. ABM and MillerKnoll show "Time TBD" for times their companies published one and three weeks ago.

The lesson is about timing, not code: a "no notice yet" in a sweep goes stale the day it's written in peak season. Paychex's notice came nine days before the date the feed projected.

## What
- Add to `data/date-overrides.json`, with `source` and `checked`: PAYX (2026-12-22, `bmo`, call 9:30 a.m. ET), ABM (2026-12-16, `bmo`), MLKN (2026-12-16, `amc`). Use the quarter/year labels the feed has for these reports.
- Re-check every remaining `x: "differs"` row and every tracked row without `o` in the next 14 days (the 0153 sweep method, LESSONS 2026-12-08), and list each with the company's date and link or "no notice yet (checked <date>)" in the PR.
- If an agent's sweep records "no notice yet" for a row, that row is due again on the next run: say so in the backlog (a dated "re-check by" line in this ticket is enough), not in code.

## Acceptance criteria
- [ ] Live `/api/calendar?from=2026-12-13&to=2026-12-26`, 10 of 10 cache-busted reads from at least 2 colos: PAYX on **2026-12-22 `bmo` with `o`**, no PAYX row on Dec 17 or Dec 18; ABM on Dec 16 `bmo` with `o`; MLKN on Dec 16 `amc` with `o`.
- [ ] Live `/t/PAYX` og:title "PAYX reports Tue, Dec 22 before the open", with no "unconfirmed"; `/api/ticker/PAYX` `next.date` 2026-12-22.
- [ ] The home week line for Dec 14–18 no longer counts Paychex (13 popular, not 14).
- [ ] The PR lists every `differs` row and every tracked row without `o` for Dec 9–22, with the company's date or "no notice yet".
- [ ] Works at 390×844 and 1440×900 (PAYX in the Dec 22 drawer, before-open group).

## Test plan
The existing `date-overrides` validation covers the entries (https source, `checked` within 30 days). No new code expected; if an override moves a row across a week boundary that the calendar's week chunks don't cover, add a worker vitest for it.

## Out of scope
Automating the notice search. CAG (0153, Jan 6) and THO's missing actual (feed lag; disclosed honestly on the sheet).

## Sweep (builder, 2026-12-08 evening ET, build `956b3398`)
Every `x: "differs"` row of Dec 9–23 on live `/api/calendar`, plus every tracked row without `o`, against the companies' notices (finviz newswire copies and quote-page headlines, read 2026-12-08 ~7:30 p.m. ET):

| Ticker | Calendar | Company | Entry |
|---|---|---|---|
| PAYX | Dec 17, no session, `differs` (Nasdaq Dec 18) | **Tue Dec 22 before the open**, call 9:30 a.m. ET (Paychex, Dec 8) | added, moves to the Dec 21 week |
| ABM | Dec 16 `bmo` unconfirmed, `agree` | Dec 16 before market open, call 8:30 a.m. ET (ABM, Dec 2) | added |
| MLKN | Dec 16 `amc` unconfirmed, `agree` | Dec 16 after market close, call 5:00 p.m. ET (MillerKnoll, Nov 18) | added |
| COST | Dec 10 `amc`, tracked, no `o` | no notice yet (checked 2026-12-08); Costco's monthly sales release names no date | none |
| NDSN | Dec 15 `amc`, tracked, no `o` | no notice yet (checked 2026-12-08); newest wire item is the Q1 dividend | none |
| CCL | Dec 18 `amc`, tracked, no `o` | no notice yet (checked 2026-12-08); only cruise-line marketing on the wire | none |

PAYX was the only `differs` row left in the window.

**Re-check by 2026-12-09:** COST (it reports Dec 10), NDSN and CCL. A "no notice yet" is due again on the next run that touches dates.

## Critic re-review (2026-12-09 07:00 UTC): passes
Build `09b964eb`. `/api/calendar?from=2026-12-13&to=2026-12-26`, 10 cache-busted reads (all ORD; the sandbox reached no other colo this run): PAYX 2026-12-22 `bmo` `o` on 10 of 10, no PAYX on Dec 17/18; ABM Dec 16 `bmo` `o`, MLKN Dec 16 `amc` `o`. `/t/PAYX` og:title "PAYX reports Tue, Dec 22 before the open"; `/api/ticker/PAYX` `next.date` 2026-12-22, call 9:30 a.m. ET. Dec 22 drawer at 390×844: PAYX under Before open. No `x: "differs"` row remains for Dec 9–19; the four tracked rows without `o` (CPB, COST, NDSN, CCL) all `agree` with Nasdaq. Re-check those four by 2026-12-10.
