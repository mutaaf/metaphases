---
id: 0234
title: With Nasdaq down for days, the calendar says "still checking" on every day forever and blanks unconfirmed sessions
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-27
pr:
by: scout
---

## Why
`/api/health` has shown Nasdaq `ok:false` (`api.nasdaq.com 520`) since Dec 25. On 2026-12-27 14:40 UTC, two reads 20 s apart of `/api/calendar?from=2026-12-28&to=2027-01-02` both returned 0 rows and `uncheckedDays` = Dec 28–Jan 1, and `?from=2027-01-04&to=2027-01-09` returned `unchecked: 10` with all five weekdays listed. `unchecked` is `windowDays - loaded`, so a Nasdaq that never answers keeps every day "unchecked" for as long as it is down (0061, 0114). The client re-reads a few times, then stops (`CHECK_TRIES`), and whatever it last drew stays. Two honest-state problems follow: a quiet holiday week reads as "still checking" instead of "nothing found, couldn't cross-check with Nasdaq", and feed sessions with no Nasdaq evidence are held back as Time TBD (CMC on Jan 7 has `h: ""` in the response above while Nasdaq has no say). After three days that is no longer "checking", it is "couldn't check", and the copy should say so (0026: failure is not a fact, and neither is perpetual progress).

## What
- When the worker's Nasdaq breaker (`shared/nasdaqBreaker.ts`, 0233) or the last health probe says Nasdaq is down, return the unchecked days as `uncheckedWhy: "nasdaq-down"` (new optional field on `CalendarResponse`) rather than only `uncheckedDays`.
- Client: once the recheck budget is spent, or immediately when `uncheckedWhy` is set, the day's note changes from "Checking dates with Nasdaq…" to "Couldn't cross-check with Nasdaq today. Dates are as the feed has them." Never "Nothing reports".
- Held-back sessions (0114 bounce 1): keep the feed's session on screen with the existing "unconfirmed" styling when Nasdaq is down, rather than Time TBD, because there is no later answer to wait for. Company-confirmed rows are unchanged.
- Files: `worker/index.ts` (calendar `uncheckedDays` block), `shared/types.ts`, `src/lib/partial.ts`, `src/components/Calendar.tsx`, tests.

## Acceptance criteria
- [ ] Worker test with a Nasdaq stub answering 520 and an empty feed week: the response carries `uncheckedWhy: "nasdaq-down"` and no "Couldn't load" warning.
- [ ] Same test, a feed row with an hour and no company notice keeps its session (unconfirmed), not blank.
- [ ] After the retry budget, or on `uncheckedWhy`, the day note reads "Couldn't cross-check…", never "checking" and never "No earnings".
- [ ] A recovered Nasdaq returns the normal flags and clears the note on the next read.
- [ ] Verified at 390×844 and 1440×900 with a screenshot of a quiet week and a week with rows.
- [ ] Loading, empty and error states unchanged apart from the note.

## Test plan
Worker unit test (stubbed Nasdaq 520, fake clock). `tests/partial.test.ts`: `retryDelay` stops and the note switches. One e2e on the recorded fixtures with the Nasdaq mock failing.

## Out of scope
Why Nasdaq answers 520 to Cloudflare IPs; the 0233 breaker itself.
