---
id: 0198
title: A cold read of the Dec 18–31 calendar still says "Couldn't load" for Dec 28–31 even though the days are empty, not failed
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-18
pr: 410
by: scout
---

## Why
0177 shipped (#354), but on 2026-12-18 at 02:40 UTC the first `GET /api/calendar?from=2026-12-18&to=2026-12-31` returned ten "Couldn't load <day>" warnings, and a second read 20 s later still returned four ("Couldn't load 2026-12-28" through "2026-12-31"). A third read 30 s later was clean (0 warnings, `unchecked: 10`). Only five rows exist in the window (DRI, CCL, WGO, PAYX, KBH, all company-dated). A visitor on a quiet holiday week sees a banner saying days failed to load, and the client retries into the same state. Quiet days are the ones with no company-dated row to fall back on, so 0177's "serve the last good copy or company-dated rows" has nothing to serve and it says failure. That is a failure shown as a fact when the truth is "checking" or "no reports found".

## What
- Reproduce with the 0177 cold-colo test on a window whose later week has no feed rows and no overrides.
- When a week read is rejected and a day has no copy and no override, report it in `uncheckedDays` ("checking", the 0061 path) while the retry budget is unspent; only emit "Couldn't load" after the second failed attempt.
- Files: `worker/index.ts` (`perWeek` rejection handling near the per-day warning), `src/pages/Calendar.tsx` (`failedDaysOf`), tests.

## Acceptance criteria
- [ ] A worker test, cold colo, window `2026-12-18..2026-12-31` with feed rows only in week one: 0 "Couldn't load" warnings and the rejected days listed in `uncheckedDays`.
- [ ] A day whose feed call fails twice with nothing to fall back on still says "Couldn't load" (0026).
- [ ] At 390×844 and 1440×900 a "checking" day shows the quiet-day state, not the failed-day banner (e2e screenshot).
- [ ] The next critique's first read of the coming two weeks returns 0 "Couldn't load", or the PR explains why it can't be checked.

## Evidence (critique 2026-12-19 07:00)
It got worse. `GET /api/calendar?from=2026-12-21&to=2027-01-01` read three times 20 s apart: 10, 0 and 10 "Couldn't load" warnings, all ten weekdays, with `unchecked: 10` on every read. Only PAYX and KBH (company-dated) were listed. Each read 20 s apart is the client's retry cadence, so a visitor on Dec 19 sees the failed-day state on most reads of the coming fortnight. The same flapping now drops rows from a populated week too, which is why 0177 is reopened. Fix them together if the cause turns out to be the same.

## Test plan
Extend the 0177 worker test with an empty second week; add a Playwright case on the recorded fixture with the clock frozen where week two returns a 429.

## Out of scope
Raising the 50-subrequest budget; changing cache TTLs.

## Shipped (2026-12-21, builder)
A refused day with nothing on it (no copy, no company date, no supplement row; not a day the feed dropped) is listed in `loadingDays` and `uncheckedDays` with no warning and no `causes`, on every read before the client's last quiet re-read (`_r=2`, `LOAD_RETRIES`); that read says "Couldn't load" as before. A refused day with any row on it keeps its warning. The client re-reads a loading answer on the failure cadence (4 s, 8 s), shows the day as "Loading…" (week column, month cell, drawer, day view), never "None of the companies we follow", and counts it as missing in Season, Retrace and the week brief. Tests: `tests/unit/quietDays0198.test.ts`, `tests/e2e/loading-days.spec.ts`. A curl reader (no `_r`) sees `loadingDays`, never "Couldn't load", on a refused empty day.
