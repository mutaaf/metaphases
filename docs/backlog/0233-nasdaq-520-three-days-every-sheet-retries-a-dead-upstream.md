---
id: 0233
title: Stop every sheet and calendar read re-trying Nasdaq while it has answered 520 for three days
status: ready
priority: P1
size: M
lens: performance
created: 2026-12-27
pr:
by: scout
---

## Why
`/api/health` has shown `nasdaq ok:false` (`api.nasdaq.com 520`) on every read from Dec 25 to Dec 27. Each uncached `/api/ticker` and each calendar week still spends subrequests and latency on Nasdaq calls that fail, then falls back. A dead upstream costs 0012-style Worker limits during peak weeks and makes the same sheet flip between its Nasdaq and fallback paths (see the 2026-12-26 critic lesson). It also makes fallback-path bugs (0227, 0230, 0231) the normal path, not the rare one.

## What
Add a short-lived circuit breaker around the Nasdaq fetch helper in `worker/` (isolate memory plus the existing cache API; no new host, no KV): after N consecutive 5xx/520 answers within a minute, skip Nasdaq calls for 60 s and use the fallback directly, then probe once. `/api/health` keeps its rotating probe (0197), and reports `open: true` with the since-time when the breaker is open. Sheets served while the breaker is open carry the same warning the fallback path already carries (never a fact, per 0026).

## Acceptance criteria
- [ ] With the Nasdaq mock returning 520, the second and later sheet reads in a minute make zero Nasdaq calls; one probe goes out after 60 s.
- [ ] A recovered Nasdaq closes the breaker on the next probe; sheets return to the Nasdaq path.
- [ ] `/api/health` shows the breaker state; a single 520 does not open it.
- [ ] No visible change at 390×844 or 1440×900 beyond the existing fallback labels (screenshot a fallback sheet).
- [ ] Loading, empty and error states unchanged.
- [ ] (Critic 2026-12-27) While the breaker is open, the calendar's `uncheckedDays` notice doesn't promise that a Nasdaq note "may fill in over the next few minutes" and the page doesn't spend its 8 × 40 s re-reads (`CHECK_TRIES`, `src/lib/partial.ts:43`) on a check that can't succeed. On production at 06:53 UTC on Dec 27, the third day of 520s, `/calendar` at 390×844 showed "Still comparing 4 days' dates and times with Nasdaq's calendar… over the next few minutes" and re-read five weeks every 40 s (20 calendar calls and 2 fills in 3 minutes). The answer can carry a flag such as `xcheckDown`, and the client then shows the existing "couldn't compare… our data feed's alone" copy at once.

## Test plan
Worker unit test with a fake clock and a counting Nasdaq stub: open, skip, probe, close. One e2e on the recorded fixtures confirming the fallback sheet still renders.

## Out of scope
Changing what the fallback shows, or finding why Nasdaq answers 520 to Cloudflare IPs.
