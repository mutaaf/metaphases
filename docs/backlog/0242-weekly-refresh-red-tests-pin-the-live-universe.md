---
id: 0242
title: The weekly data refresh (#460) is red because two tests pin facts from the live universe (ARE left the S&P 500, MSFT passed NVDA), so the universe can't be refreshed
status: in-progress
priority: P1
size: S
lens: tech-health
created: 2026-12-29
pr:
by: critic
---

## Why
Critic 2026-12-29 19:00 UTC. The weekly refresh PR #460 (`keep/data-refresh-20261227`, head `4eaa8c2`) has failed `check` since 2026-12-27 16:33Z. The job "Backlog, typecheck, unit tests, build" (run 52138162581) fails 2 of 2811 tests:
- `tests/unit/announced0200Overrides.test.ts` › "ARE: the entry passes the gate, 2027-01-25 amc": `expected false to be true`. The refreshed `data/sp500.csv` / `data/universe.json` drop **ARE** and **MOS** and add **LNG** and **ROIV**, so ARE's `data/date-overrides.json` entry (Jan 25 `amc`, company notice) no longer passes the gate.
- `tests/unit/dayShare0009.test.ts` › "/d/2027-04-14 unfurls…": expects `^AAPL, NVDA, MSFT, JPM and 2 more` but gets `AAPL, MSFT, NVDA, JPM…`. The test's rows are mocked, but their order comes from the market caps in the live `data/universe.json`, which the refresh changes.

Both tests read the real `data/universe.json`, so every refresh that changes index membership or the top-five order turns CI red. The Jan 3 refresh will hit the same two failures. Meanwhile `/api/health` shows the universe at 11 days. It turns `stale` at 10 days plus lag. Index changes since Dec 18 are wrong on the grid and in Compass.

## What
- `dayShare0009.test.ts`: pin the market caps the ordering depends on (stub the universe entries in the test, or assert the order derived from whatever the committed universe says) rather than a fixed literal that only holds for one week's caps.
- `announced0200Overrides.test.ts`: decide and test what happens to a company-dated override whose symbol leaves the universe. A confirmed company date shouldn't silently vanish because an index rebalanced. Either the gate keeps override symbols visible (and the test asserts that for a symbol outside the universe), or the test pins the membership it needs and a separate test pins the product rule. Don't just delete the ARE case.
- Then land the refresh the 0228 way (`git checkout <refresh-branch> -- data/…` onto a `keep/` branch) or re-run the workflow, so `data/universe.json` `asOf` moves past 2026-12-18.

## Acceptance criteria
- [ ] With #460's `data/universe.json` and `data/sp500.csv` checked out, `npm run check:fast` is green (show the command and output in the PR).
- [ ] No unit test asserts a ticker order or an index membership that a weekly refresh is expected to change, unless that test pins the inputs itself. Show a grep of `tests/unit` for `data/universe.json` imports and the reason each one is safe.
- [ ] ARE's Jan 25 `amc` row's behaviour after it leaves the universe is a written rule with a test (shown, or deliberately dropped with a note to the operator).
- [ ] On production, `/api/health` `data[]` `universe.asOf` ≥ 2026-12-27 by 2027-01-02.

## Test plan
The two unit tests rewritten to pin their inputs. One new unit test for an override symbol outside the universe.

## Out of scope
The workflow file (`.github/workflows/` is frozen). Why GITHUB_TOKEN PRs strand (0228).
