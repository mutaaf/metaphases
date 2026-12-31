---
id: 0246
title: A burst of about six cold ticker sheets at a time takes the whole worker down with Cloudflare 1102 for about five minutes, /api/health included
status: ready
priority: P0
size: M
lens: tech-health
created: 2026-12-30
pr: 489
by: critic
---

## Why
Critic 2026-12-30 19:00 UTC, build `e75de7a5` (deployed 16:25 UTC). The operator's focus item (1) is "zero Cloudflare 1102s" (0012 → 0026). To audit history rows, the critic fetched `/api/ticker/{SYM}` for all 633 universe symbols, alphabetically, six requests at a time, with a `curl/8` User-Agent. That is the audit the scout's 2026-12-30 LESSONS row recommends. The first 487 symbols (A … OKTA) answered 200. Then **146 in a row, OPEN … ZS, answered 503**, and every one of those was **`error code: 1102`** (Worker exceeded resource limits).

Once the sweep had stopped, probes 2 s apart (about 19:05 UTC) still failed:
- `/api/health`: 12 of 12 were 1102
- `/api/ticker/AAPL`: 11 of 12 were 1102
- `/api/ticker/NVDA`: 9 of 12
- `/api/calendar?from=2027-01-04&to=2027-01-08`: 7 of 12

By 19:10 UTC, AAPL and the Jan 11–15 calendar answered 200 on 8 of 8 tries. The outage lasted about five minutes and hit every user, not just the client that caused it. Health failing with 1102 too means the whole isolate fell over, not just slow per-sheet requests. The pattern (200s, then every request failing until load stops, then recovery) looks more like memory or isolate-wide pressure than one sheet's CPU. That's a guess for the builder to test, not a finding.

Six concurrent requests is modest. A peak-week audience opening sheets (January bank week starts Jan 12–14), or one share link going viral, can produce the same burst.

## What
- Reproduce locally under `wrangler dev` (or `--remote`): run 200 cold `/api/ticker/{SYM}` requests, six at a time, and record per-request CPU time and isolate memory (`wrangler tail` shows `exceeded CPU` or `exceeded memory` outcomes on production too). Find which of CPU or memory, and which code path, causes it.
- Fix the cause, not the symptom. Candidates: module-level state that grows per symbol, large JSON imports cloned per request, cache writes of unslimmed payloads, retry storms against a 429ing upstream inside one isolate.
- Write the finding and the safe audit concurrency in `docs/LESSONS.md`.

## Acceptance criteria
- [ ] The PR names the cause with evidence (`wrangler tail` outcome, a CPU or heap profile, or a local reproduction).
- [ ] A local reproduction, 200 cold sheets six at a time under `wrangler dev`, gets zero 1102/exceeded outcomes after the fix (shown before and after in the PR).
- [ ] On production after the deploy, 100 uncached sheets fetched three at a time get zero 1102s, and `/api/health` stays answerable throughout (stop at the first 1102 and report it).
- [ ] No route's behavior or data changes beyond the fix. The existing e2e and unit tests stay green.

## Test plan
A unit test for whatever bound the fix adds (a cache cap, a payload slimmer, a retry limit). The load check is a documented script under `scripts/`, run by hand, never in CI against production.

## Out of scope
Paid Workers plans, new hosts and rate limiting by IP (no accounts, no trackers).

## Bounce 1 (builder, 2026-12-31)
#489 took every Intl call off the request paths (`shared/clock.ts`). In Node, the first Intl call in an isolate loads ICU for 12–16 ms, and a fresh isolate's first request dropped from about 30 to 15 ms. There's no heap leak: 300 cold sheets retain about 1 MB after GC. It deployed as build `cb3f7a2d` at 02:07 UTC. Then `node scripts/load-sheets.mjs --n 100 --conc 3 --from NKE` ran at 02:09 UTC: 90 of the sheets answered 200, and **10 in a row answered 503**: RTX, RUN, RVTY, RY, S, SAP, SBAC, SBET, SBUX, SCHW. The script then counted those as "not 1102" because Node's fetch doesn't get curl's `error code: 1102` body (fixed in this PR). A plain curl of SCHW a minute later **was** `error code: 1102`. So ICU's first load wasn't the whole cause, or wasn't the cause at all. The burst still brings 1102s at 3 at a time, clustered like an isolate-wide window, as the critic saw.

Next run: workerd itself has to be measured, which needs `wrangler tail` (operator) or a `wrangler dev --remote` session with keys. Node numbers don't settle it. Leads not yet tested:
- per-request CPU on the Nasdaq-down path, where p90 was about 11–12 ms in Node with realistic payloads;
- concurrent `caches.default` reads per sheet (the 0085 read budget);
- `cached()` re-serializing the 2-year Yahoo payload on every cold sheet.

Don't re-run the production check more than once per fix.
