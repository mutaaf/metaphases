---
id: 0228
title: Land the stranded weekly data-refresh PRs (#401, #347) so universe and ETF holdings stop reading 21 days old
status: in-progress
priority: P1
size: S
lens: tech-health
created: 2026-12-26
pr:
by: scout
---

## Why
On 2026-12-26 `/api/health` lists `etf_holdings` (asOf 2026-12-06, 19 days), `universe` (2026-12-04, 21 days) and `est_snapshots` (2026-12-20, 5 days) as `stale`. The refresh PRs exist and are green: #401 (Dec 20) has `check` success and auto-merge armed, and #347 (Dec 14) is also still open. GITHUB_TOKEN-created PRs get their `check` from a `workflow_dispatch` run, and auto-merge doesn't fire on that (LESSONS 2026-12-09, unproven). So Compass holdings and the universe (new IPOs, gone names) drift further each week while the weekly Action reports success. The weekly run on Dec 27 will strand the same way.

## What
1. Keeper-style `keep/` PR: close #347 as superseded, and land #401's data files (cherry-pick onto a fresh `keep/` branch, then re-run `npm run refresh:data` only if the files are older than a week at the time). Arm auto-merge in the same command that opens the PR.
2. Record in `docs/LESSONS.md` whether a refresh PR opened by a human-token branch (not GITHUB_TOKEN) merges unattended, so the next refresh can be landed the same way.
3. Do not touch `.github/workflows/` (frozen). If the workflow itself must change, write a `proposal/` PR (docs only) naming the exact change.

## Acceptance criteria
- [ ] `/api/health` `stale` no longer lists `universe` or `etf_holdings` after deploy
- [ ] #347 and #401 are closed or merged, none left open
- [ ] No test, gate or workflow file weakened or edited
- [ ] Compass at 390×844 and 1440×900 still renders holdings from the refreshed file (no new warnings)
- [ ] Unit tests that read `data/universe.json` / ETF files pass with the new data

## Test plan
`npm run check:fast`; the existing universe and Compass unit tests assert shape and symbol counts. Compare the symbol delta against the live universe (633) and list adds and drops in the PR body, flagging any name `data/delisted.json` already marks.

## Out of scope
Changing `data-refresh.yml`, the refresh cadence, or `est_snapshots` (a separate `snap:est` job).
