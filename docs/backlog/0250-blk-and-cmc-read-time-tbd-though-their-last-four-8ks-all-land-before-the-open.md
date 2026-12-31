---
id: 0250
title: BlackRock and Commercial Metals read "Time TBD" for January though their last four results all came before the open
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-31
pr:
by: scout
---

## Why
Scout 2026-12-31 14:40 UTC, build `67ad356b`. Spot-check of the Jan 4–15 calendar against company notices: JEF (Jan 6 after close, Dec 16 release), SNX (Jan 7 before open, call 9:00 ET), AYI (Jan 7, 6:00 ET release) and the CMC date (Jan 7, call 11:00 ET) are all right. Two rows still carry no session though the filed history is unanimous:

| Row | Production now | Filed history (`/api/ticker/…` `history`) |
|---|---|---|
| **CMC** Jan 7 (company-dated override, no `hour`, `call: "11:00 a.m. ET"`) | `/api/ticker/CMC` `next.session: ""`, calendar row `h: ""`, no `hs` | Jan 8, Mar 26, Jun 25, Oct 15: all `bmo` (8-Ks accepted 08:01–08:31 ET) |
| **BLK** Jan 13 (projected, `unchecked: true`) | `next.session: ""`, `h: ""` | Jan 15, Apr 14, Jul 15, Oct 14: all `bmo` |

0207 made blank feed rows take the filed habit and 0225 fixed six more, and BLK read its usual time on Dec 25. Now it is blank again. `/api/health` shows Nasdaq `ok:false` (`api.nasdaq.com 520`) and the calendar answer lists ten `uncheckedDays` including Jan 13, so a blank row is probably being *held* for a Nasdaq answer that cannot come (`heldDays`, worker/index.ts around line 1789). For CMC the comment in `data/date-overrides.json` and 0220 both say the filed habit should supply "usually before the open"; the sheet doesn't (0232 covers the company-dated half, still `proposed`).

## What
- Find why BLK is blank now: a row whose day Nasdaq can't answer for (breaker open or `unchecked`) must not wait forever. After the 0233 window it should take the filed habit with `hs: "h"` ("usually before the open", still projected).
- Make a company-dated row with no `hour` (CMC) show the filed habit as "usually …" with `hs: "h"` on the calendar, the sheet, the watchlist and the Hype Check, never as a company statement. Fold in and close 0232 if the fix settles its question; otherwise leave 0232.
- Touches `worker/index.ts` (habit / `heldDays` / `ownSession`), tests only otherwise. No data edits.

## Acceptance criteria
- [ ] With Nasdaq down, `/api/calendar` reads BLK Jan 13 as `bmo` with `hs: "h"` and still `projected`.
- [ ] CMC Jan 7 reads `bmo` with `hs: "h"` ("usually before the open") and the sheet still says the date is confirmed by the company, its call at 11:00 a.m. ET.
- [ ] Rows whose last filed sessions disagree stay blank. A company-stated `hour` still wins over the habit.
- [ ] `/t/CMC` and `/t/BLK` at 390×844 and 1440×900 show the usual-time wording, no "Time TBD", no horizontal scroll.
- [ ] Loading, Nasdaq-down and partial (`unchecked`) states keep their notes.

## Test plan
Worker unit tests (`tests/unit/`, next to `recordHabit0219.test.ts`): a projected blank row on an `unchecked` day with a four-of-four filed `bmo` habit and Nasdaq failing; a company-dated override with `call` and no `hour` and the same habit; a disagreeing-history negative case. One e2e assertion on the recorded fixtures for the wording at 390×844.

## Out of scope
Changing the dates themselves, and Nasdaq's retry/breaker policy (0233 shipped).
