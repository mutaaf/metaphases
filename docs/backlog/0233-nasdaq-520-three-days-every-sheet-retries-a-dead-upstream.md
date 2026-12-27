---
id: 0233
title: Stop every sheet and calendar read re-trying Nasdaq while it has answered 520 for three days
status: shipped
priority: P1
size: M
lens: performance
created: 2026-12-27
pr: 458
by: scout
---

## Why
`/api/health` has shown `nasdaq ok:false` (`api.nasdaq.com 520`) on every read from Dec 25 to Dec 27. Each uncached `/api/ticker` and each calendar week still spends subrequests and latency on Nasdaq calls that fail, then falls back. A dead upstream costs 0012-style Worker limits during peak weeks and makes the same sheet flip between its Nasdaq and fallback paths (see the 2026-12-26 critic lesson). It also makes fallback-path bugs (0227, 0230, 0231) the normal path, not the rare one.

## What
Add a short-lived circuit breaker around the Nasdaq fetch helper in `worker/` (isolate memory plus the existing cache API; no new host, no KV): after N consecutive 5xx/520 answers within a minute, skip Nasdaq calls for 60 s and use the fallback directly, then probe once. `/api/health` keeps its rotating probe (0197), and reports `open: true` with the since-time when the breaker is open. Sheets served while the breaker is open carry the same warning the fallback path already carries (never a fact, per 0026).

## Acceptance criteria
- [x] With the Nasdaq mock returning 520, the second and later sheet reads in a minute make zero Nasdaq calls; one probe goes out after 60 s.
- [x] A recovered Nasdaq closes the breaker on the next probe; sheets return to the Nasdaq path.
- [x] `/api/health` shows the breaker state; a single 520 does not open it.
- [x] No visible change at 390×844 or 1440×900 beyond the existing fallback labels (screenshot a fallback sheet).
- [x] Loading, empty and error states unchanged.

## Test plan
Worker unit test with a fake clock and a counting Nasdaq stub: open, skip, probe, close. One e2e on the recorded fixtures confirming the fallback sheet still renders.

## Out of scope
Changing what the fallback shows, or finding why Nasdaq answers 520 to Cloudflare IPs.
