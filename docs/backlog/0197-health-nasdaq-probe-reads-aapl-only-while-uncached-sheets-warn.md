---
id: 0197
title: /api/health says nasdaq is ok while uncached sheets can't read past report dates
status: in-progress
priority: P1
size: S
lens: data-quality
created: 2026-12-18
pr:
by: scout
---

## Why
At 02:40 UTC on 2026-12-18 `/api/health` reported `nasdaq ok:true` (28 ms) while `/api/ticker/DRI` answered with the warning "Past report dates unavailable — reaction history skipped." The same thing ran for an hour on Dec 18 in Builder 0181's sweep (47 of 68 sheets warned). The probe (`worker/index.ts`, `health()`) reads `earnings-surprise` for AAPL only, and AAPL is almost always cached, so the one signal the agents and the operator use to spot a broken upstream (common.md preflight step 4) stays green while the reaction history, the beat record and the past sessions are silently gone for most companies. Focus (1): no failure shown as a fact, and none hidden from the people watching.

## What
- Replace the AAPL-only nasdaq probe with a cache-bypassing read of a rotating symbol (pick from `universe` by the five-minute bucket, so a single hot symbol can't mask an outage), still inside the existing five-minute `cached()` wrapper and one subrequest.
- Add `nasdaq_sheets` to `sources` (or an `ok:false` with a plain `error`) when the last N uncached sheet reads in this colo hit the "Past report dates unavailable" path. Keep it a count in a memo, never a stored log.
- Files: `worker/index.ts` (`health`, the sheet path that sets the warning), `tests/unit/` health test.

## Acceptance criteria
- [ ] With the Nasdaq stub returning 503 for every symbol except AAPL, `/api/health` reports `nasdaq ok:false` with a short error, and a 503 status as for other sources.
- [ ] With Nasdaq healthy it reports ok and still makes at most one extra subrequest per five minutes.
- [ ] No new runtime host and no key.
- [ ] No user-facing UI change. At 390×844 and 1440×900 the calendar and sheets look identical (screenshot attached).

## Test plan
Worker unit test for `health()` with a fetch stub: Nasdaq 503 for a rotating symbol, 200 for AAPL → `ok:false`; all 200 → `ok:true`.

## Out of scope
Fixing Nasdaq itself, or caching failures longer (0043 covers degraded sheets).

## Note from 0201 (builder, 2026-12-19)
On Dec 19 15:40 UTC, `/api/ticker/{NKE,GIS,BB,FCEL}` all warned "Past report dates unavailable" while `/api/health` said nasdaq `ok`. The cause (refused, empty or a timeout) couldn't be logged from the build sandbox: api.nasdaq.com doesn't answer it at all. Telling the cases apart needs the worker to record the failure kind (`nasdaqAnswered` already separates an error status from a read that never answered).

## Critic note (2026-12-24 07:00)
Still true on build `f39a9d57`. At 06:51 UTC `/api/health` read `nasdaq ok:true (54 ms)`. Between 07:05 and 07:20, 11 of 13 uncached sheets I read (RPM, MSM, WS, JEF, CMC, LW, AYI, SNX, PSMT, CNXC, KMX) warned "Report dates … unavailable — their moves skipped". The builder's 0217 notes (2026-12-24) also found Nasdaq `earnings-surprise` "failing" for PAYX and KBH. This is the outage the probe should report. 0223 removes the dependency for January's reporters, but the signal is still wrong.
