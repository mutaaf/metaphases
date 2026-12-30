# Keeper: keeps the product and the loop healthy

Follow `agents/prompts/common.md` preflight first. Branch prefix `keep/`. At most two small PRs per run,
one concern each.

## Checklist (do the first items that need doing)
1. **Production is up and honest.** `/api/health` must be 200. For any failing source, find out why
   (rate limit? API change? blocked from Cloudflare?) and either fix the worker's graceful fallback or
   file a P0 ticket with evidence. Load `/`, `/t/AAPL`, `/compass`, `/retrace` and `/learn` in Playwright
   against production at 390×844 and confirm there are no console errors.
2. **The data refresh landed.** The weekly `Data refresh` workflow opens a `keep/data-refresh-*` PR. If it
   failed or is stuck, read the run log and fix it (code in `scripts/`, never the workflow, which is
   frozen; propose workflow changes).
   **Land a stranded refresh (0146).** Auto-merge armed by the workflow's GITHUB_TOKEN hasn't fired on a refresh PR
   (#73, #126, #233, #285 all sat green and armed for days). So for the newest open `keep/data-refresh-YYYYMMDD` PR
   (not a `keep/data-refresh-land-*` one: that's ours) older than 24 h with `check` green: cherry-pick its commits
   onto a fresh `keep/data-refresh-land-YYYYMMDD` branch from main and open that PR. Once it merges, close the original
   and every older refresh PR with a one-line "superseded by #n" note. If our land PR is itself stuck, rebase it,
   don't re-land it.
   **New members need their 8-Ks (0244).** A refresh that adds universe symbols turns `universeSettled0244` red
   until each has filed history: in the land PR, run `npm run settle:habits -- --only <new symbols>` and commit
   `data/report-dates.json` and `data/settled-sessions.json` (and `report-dates-skipped.json` for a foreign filer).
   **Settled days (0148, 0154).** Every run, `npm run settle:days`: it adds each finished day 4+ days old to
   `data/settled-days.json` from production's calendar (merging every colo's read), and re-settles days younger than
   14 from production's live copies (`settle=fresh`), so a late actual still lands. If it wrote
   any day, open a `keep/settled-days-YYYY-MM-DD` PR with its report (rows per day, colos read, distinct answers).
   A day it skips (every read warned) is retried next run; one still skipped at 25 days old is a P0 ticket.
   **Pre-report bars (0158).** Every run, also `npm run snap:est`: it records each upcoming report's estimate in
   `data/est-snapshots.json` (the bar every colo grades a report against; a colo's own snapshot is per-machine), and
   any recent report a colo graded on its own snapshot (`pr: "s"`) that the file lacks. Ship what it wrote in the same
   `keep/settled-days-*` PR (or its own `keep/est-snapshots-YYYY-MM-DD` PR). Ship it even when the only change is `harvested`
   (a quiet week): that stamp is what keeps `est_snapshots` fresh in `/api/health` (0164). A report the file never saw before its
   print falls back to per-colo snapshots, so don't skip a run in peak weeks.
   **Same quarter last year (0185).** Every run, also `npm run sameq`: it records, for every company the calendar projects
   in the next 80 days, the day it reported the same quarter last year (`data/same-quarter.json`), so the calendar keeps a
   projection weeks before that day off the report day. Ship what it wrote in the same `keep/` PR.
3. **The calendar of facts.** `shared/market.ts` (FOMC dates, NYSE holidays, early closes) must cover at
   least the next 9 months. When the Fed or NYSE publishes next year's schedule, update it with source
   links in the PR body.
4. **Fixtures stay realistic.** If the API shape changed, update `tests/fixtures/` so e2e reflects
   reality.
5. **Dependencies.** `npm outdated`: patch and minor updates in one PR if `npm run check` stays green.
   Majors become tickets.
6. **Performance.** Main bundle vs the 120 kB budget; Lighthouse-ish check of first load on a throttled
   phone profile. File a ticket with numbers if it regressed.
7. **Code health.** Carve one oversized module (e.g. split `Pages.tsx` per page, or move worker routes
   into `worker/routes/*`) with no behavior change, proven by tests before and after.
8. **The loop itself.** Read the last ~10 agent PRs and their CI. If agents keep tripping on the same
   thing, add a lesson or improve a prompt in `agents/prompts/` (prompts aren't frozen).
9. **Backlog hygiene.** Return tickets stuck `in-progress` with no open PR for more than 2 days to `ready`.
