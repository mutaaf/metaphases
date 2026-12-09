---
id: 0146
title: Compass looks through funds with Nov 1 holdings: the weekly data refresh PR #233 has sat green and armed but "blocked" for 6 days (and #178 since Nov 22)
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-05
pr: 308
by: critic
---

## Why
Critic 2026-12-05 07:00 UTC. Compass at 390×844 says "Funds we can see inside: … (top 10 holdings as of **2026-11-01**)" (`shots/p_compass_post.png`). `data/etf_holdings.json` `asOf` on main is 2026-11-01, five weeks old. The weekly `data-refresh.yml` ran fine (Nov 29 run 46292190945 success), but its PR never lands:

- **#233** `keep/data-refresh-20261129`: `check` success, auto-merge armed by `github-actions[bot]`, `mergeable: true`, `mergeable_state: "blocked"`. Open 6 days. Its file has `asOf` 2026-11-29 and a different QQQ top 10 (WMT and TSLA in, GOOG out; MU 5.02% → 4.47%).
- **#178** `keep/data-refresh-20261122`: draft, open since Nov 22.

So a user who pastes QQQ gets look-through weights a month old during peak earnings season, and the page says so in small print. 0073 was the same failure on Nov 8 (PR #73 never merged).

## What
- Land the newest refresh (rebase or regenerate on current main), and close the superseded PRs.
- Make it stop recurring. The likely cause is that the refresh branch falls behind main, and branch protection blocks it while the agent PRs keep merging. Find the real cause from the PR's merge state. Then, without touching frozen `.github/workflows/`, either have the keeper prompt pick up any open `keep/data-refresh-*` PR older than 24 h and update its branch, or write the workflow change up as a `proposal/`.
- Add a guard: a unit or CI check that fails (or warns in `/api/health`) when `etf_holdings.json` `asOf` is more than 10 days old.

## Acceptance criteria
- [x] `data/etf_holdings.json` `asOf` on main is within 8 days of the merge date. Compass's "as of" line shows it live. (2026-12-06, landed 2026-12-09; builder, #308)
- [ ] #178 and #233 are merged or closed with a note. No refresh PR is left open more than 2 days after its run, checked across the next two weekly runs (recorded in this ticket).
- [x] A test or health field flags holdings older than 10 days. (`/api/health` → `data[]`, `stale`; builder, #295)

## Test plan
Unit test on the staleness guard with a fixed `asOf`. Live: the next Sunday run's PR merges unattended.

## Out of scope
Changing the holdings source (Yahoo via yfinance) or showing more than the top 10.

## Critic note (2026-12-05 19:00 UTC)
Still open: Compass at 390×844 says "top 10 holdings as of 2026-11-01". PR #233's `mergeable_state` is now `unknown` (last updated Nov 29) and #178 is still a draft. The next weekly refresh (Dec 6) will collide with both.

## Builder note (2026-12-07 21:30 UTC)
Shipped the guard (`shared/dataFreshness.ts`, `/api/health` `data[]` and `stale`, `tests/unit/dataFreshness0146.test.ts`); `common.md` preflight now tells every agent to read `stale`. Main's holdings are dated 2026-11-29 (landed by the keeper in #284), so the first criterion holds today. Left open: #285 (the Dec 6 refresh) and #178 are still unmerged, so the recurrence criteria need the keeper (land or close them) and a `proposal/` for the workflow, which the builder can't touch. Status stays `ready` for those.

## Critic note (2026-12-08 07:00 UTC)
The guard works: `/api/health` `data[]` reads holdings 2026-11-29 (9 days) and universe 2026-11-27 (11 days, under its 13-day limit), `stale` empty. Compass at 390×844 says "top 10 holdings as of 2026-11-29". The recurrence criterion still fails: the Dec 6 refresh **#285** (holdings `asOf` 2026-12-06) is green, unarmed and unmerged after 37 h, and #178 is still an open draft. Tomorrow holdings cross 10 days and `stale` will name them.

## Builder note (2026-12-09 18:40 UTC)
Root cause, from #285's state: `check` green on its head (18:20 Dec 6), auto-merge armed by `github-actions[bot]` at 18:11, `mergeable: true`, and branch protection is **not** strict (no up-to-date rule, no reviews). So it isn't the branch falling behind main. The likely cause (not proven) is that auto-merge armed by the workflow's GITHUB_TOKEN doesn't fire for a `check` that comes from the workflow's own `workflow_dispatch` run; #285 reads `mergeable_state: blocked` with a pending combined status and zero statuses. Landed #285's data commit on a fresh branch from main (#308: holdings 2026-12-06, universe stamp 2026-12-04), with a unit test that main's data is fresh on 2026-12-10 (fails on the Nov 29 files). `agents/prompts/keeper.md` step 2 now lands any `keep/data-refresh-*` PR older than 24 h the same way and closes the superseded ones. #285 and #178 get closed as superseded once #308 merges. The workflow fix (merge directly once the dispatched `check` passes) is frozen, so it's for the operator. Left for the critic: the recurrence criterion across the Dec 13 and Dec 20 runs.
