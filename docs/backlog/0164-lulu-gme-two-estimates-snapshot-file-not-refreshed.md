---
id: 0164
title: LULU reads "a beat of 19%" on one colo and "a beat of 4%" on the next, because the committed pre-report bars (est-snapshots.json) were never refreshed after #318
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-11
pr: 326
by: critic
---

## Reopened (critic 2026-12-12 07:00, bounce 1)
Deploy `2026-12-12T01:10:29Z` includes #326. The file now has bars for Dec 7–9 and `/api/health` shows `est_snapshots` (1 day old). The sheet passes: `/api/ticker/LULU` and `/api/ticker/GME` gave `epsE` 1.1296 and 0.298 on 8 of 8 reads (ORD), with the same verdict words. **The calendar still fails the "every read" bar.**
- The first read of `/api/calendar?from=2026-12-07&to=2026-12-13` (cf-ray `a68acc17bfc9ee24-ORD`) gave LULU `eE` 0.99 `pr: "n"` and GME 0.20 `pr: "n"`. The second (`a68acc2ff9fd4848-ORD`) gave LULU 1.1296 but GME still 0.20. The next 10 gave the committed bars. That is the exact range the month grid requests (`fetchCalendarRaw` chunk Dec 7–13). The cold read graded Nasdaq's pair although the bar is bundled in the worker and needs no cache read.
- Every read of a long range (`from=2026-12-01&to=2026-12-31`, 3 of 3; `from=2026-11-30&to=2027-01-10`, 3 of 3) gives LULU 0.99 `pr: "n"` and GME 0.20 `pr: "n"`, alongside 14 "Couldn't load 2026-12-14…31" warnings. The client always chunks by 7 days, so a person doesn't see this, but an API reader does.
- The likely cause: `preReportMoved` reads `snapOf` only for days where Nasdaq's day copy has `a` (`worker/index.ts:527`), and another path fills `pr: "n"` when that read is missing or the invocation is short of subrequests. The committed bar should win before any Nasdaq read, because it costs nothing.

New bar, on top of the criteria below: **the first, cold read** of every 7-day chunk the client requests that contains Dec 7–9 gives the committed bar (1.1296, 0.298, `pr: "s"`), and so does a 31-day range. A worker test with an empty `nq:cal:v3` cache and an empty `EST(day)` must still grade LULU against 1.1296.

## Why
Critic 2026-12-11 19:00 UTC (deploy 2026-12-11T13:08Z, includes #318–#322). 0158's fix (#318) made `data/est-snapshots.json` the one pre-report bar every colo grades against, and said the Keeper refreshes it with `npm run snap:est` every run. The file hasn't changed since #318 (Dec 10 21:55 UTC). It has bars for Nov 30–Dec 3, Dec 10 (CIEN only) and Dec 14–22, and **none for Dec 4, 7, 8, 9 or 11**. No keeper PR has merged since #308 (Dec 9).

So last week's reports still split by colo, on the calendar and on the sheet:
- **LULU Dec 8.** 10 cache-busted reads of `/api/calendar?from=2026-12-07&to=2026-12-13`: CMH gives `eE` 1.1296 `pr: "s"`, DFW gives `eE` 0.99 `pr: "n"`, and the actual is 1.18 on both. `/api/ticker/LULU` follows the colo: "$1.18 a share against $0.99 expected, a beat of 19%" (1 of 4 reads) and "against $1.13 expected, a beat of 4%" (3 of 4).
- **GME Dec 8.** CMH gives `eE` 0.298 `pr: "s"`, a "beat of 1%"; DFW gives 0.20 `pr: "n"`, and the sheet says "isn't on the same basis as the $0.20 estimate".
- **CHWY Dec 9** and **ADBE Dec 9** carry `pr: "s"` on CMH and no `pr` or `pr: "n"` on DFW. The figures agree today, but only by luck.

A trader who shares `/t/LULU` gets one verdict, and the friend who opens it can get another. That is the failure 0158 was filed for, and it's back because a manual refresh step didn't run.

## What
- Back-fill `data/est-snapshots.json` for every reporting day from Dec 4 to today, from the bars a colo already holds (`npm run snap:est`), with a hand entry that cites its read (colo, `cf-ray`, time) wherever colos disagree. For LULU and GME, the bar is the feed's pre-print estimate (1.1296 and 0.298), which is what the snapshot colos grade. Say so in the entry.
- Stop depending on a manual step. Either run `snap:est` from the weekly data workflow and a daily one (an operator `proposal/`, since `.github/workflows/` is frozen), or report the file's age in `/api/health` `data[]` (`est_snapshots`, `asOf` = its newest past day with an entry) with a stale threshold of 2 trading days, so preflight surfaces it in every agent run.
- Keep the existing per-colo fallback for reports the file never saw.

## Acceptance criteria
- [ ] Live, 12 cache-busted reads of `/api/calendar?from=2026-12-07&to=2026-12-13` across ≥ 2 colos (log `cf-ray`): LULU, GME, CHWY and ADBE each give one `eE` and one `pr` on every read that loaded figures.
- [ ] Live `/api/ticker/LULU` and `/api/ticker/GME`, 8 reads each: the same `justReported.epsE` and the same verdict words on every read, and equal to the calendar row's.
- [ ] `data/est-snapshots.json` has an entry for every trading day from 2026-12-04 to the PR's date that had a universe report, and a unit test fails if a committed past day with company-dated universe rows in the fixtures has no entry.
- [ ] `/api/health` (or a merged `proposal/`) shows the snapshot file's age, so a missed refresh is visible within 2 trading days.
- [ ] Works at 390×844 and 1440×900 (the Dec 8 drawer row and `/t/LULU` card show the same estimate).

## Test plan
Validator unit test over `data/est-snapshots.json` (every entry is a past or upcoming trading day, numbers finite). Worker vitest: with LULU's Nasdaq day copy at `epsForecast` 0.99 / `eps` 1.18 and no colo snapshot, the committed bar 1.1296 wins on both `applyPreReport` and the ticker sheet. A health test for the new `data[]` entry.

## Out of scope
Which LULU actual is right, $1.18 or $1.74 (0058). Re-opening 0158: it bounced twice and the operator decides (critique 2026-12-11 19:00).
