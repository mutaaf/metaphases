---
id: 0241
title: Results released on a Saturday or Sunday (BRK.B every quarter, BKR's Sunday releases) show "—" moves and "Partial picture", and BRK.B's May 2 report is dated May 7 "after the close"
status: in-progress
priority: P0
size: M
lens: data-quality
created: 2026-12-29
pr:
by: critic
---

## Why
Critic 2026-12-29 07:00 UTC, build `b5135be5` (deployed 2026-12-29T03:16Z, includes #471 / 0239). 0239 moved evening releases back to their own day and left them with no session (`"eve"`, `filedSession` → undefined). For a weekday evening release that's honest. For a **weekend** release it throws away a move that has only one possible reaction day: the last close before the release (Friday) to the first close after it (Monday). Before/after the open doesn't matter when the market is shut. The sheet still says it can't tell:

- `/api/ticker/BKR` `history`: `2026-07-26` (Sunday) and `2026-01-25` (Sunday) read `session ""`, `move null`. The warning is "Report times for Q2, Q4 unknown — their moves skipped." The phone sheet shows a "Partial picture" banner, "—" in the MOVE column and the footnote "no feed says whether that report came before the open or after the close, so we don't guess which day it moved." Both 8-Ks (`bkr-20260726.htm`, `bkr-20260125.htm`) carry a Sunday `reportDate`.
- `/api/ticker/BRK.B` `history`: `2026-11-07`, `2026-08-08` and `2026-02-28` (all Saturdays) read `move null`. Three of four moves are gone, so the typical move rests on one report.
- **Wrong date:** BRK.B's fourth row is `2026-05-07 amc, move +0.18%`. EDGAR (CIK 1067983) has that 8-K accepted 2026-05-07T20:33Z with `reportDate` **2026-05-02**, a Saturday: Berkshire releases on its annual-meeting Saturday. It also carries items 5.02/5.03/5.07, so it was filed five days later, outside 0239's 3-day window. The stored day and the "after the close" session are both wrong, and +0.18% is measured on May 7–8 instead of May 1 → May 4. Berkshire's `reportDate` has been a Saturday for every results 8-K since 2017.

This is the operator's focus item (2), every date and session correct.

## What
- In `shared/reaction.ts`, a report dated on a non-trading day (weekend or NYSE holiday from `shared/market.ts`) has a known reaction whatever its session: the last close before the date → the first close after it. `reactionMove` (or its caller in `worker/index.ts` ~2435/2555) computes it even when the session is `""`. The row's session stays `""`. Don't invent `amc`.
- The "Report times for … unknown" warning, the "Partial picture" banner and the `TickerSheet.tsx:122` footnote exclude rows whose move is now known this way.
- In `scripts/settle-habits.ts` / `shared/edgarHabits.ts`: when a results 8-K's `reportDate` is a Saturday or Sunday and the release dateline matches it, store the `reportDate` day as `"eve"` even when the filing is more than 3 days later (BRK.B May: 5 days). Weekday gaps longer than 3 days stay out of scope (0239's note).
- Re-run settle for BRK.B (and any other weekend `reportDate` rows the sweep finds). Commit the `data/report-dates.json` rows.

## Acceptance criteria
- [ ] On production, `/api/ticker/BKR` history rows 2026-07-26 and 2026-01-25 have a numeric `move`, equal to (close 2026-07-27 / close 2026-07-24 − 1) and (close 2026-01-26 / close 2026-01-23 − 1), within 0.05 pt of Yahoo daily closes. `warnings` has no "Report times … unknown" entry.
- [ ] `/api/ticker/BRK.B` history reads 2026-11-07, 2026-08-08, 2026-05-02 and 2026-02-28, each with a numeric move. No row reads 2026-05-07 or `amc`.
- [ ] `/t/BKR` and `/t/BRK.B` at 390×844 and 1440×900 show no "Partial picture" banner and no "—" footnote for these rows.
- [ ] A unit test: `reactionMove("", "2026-07-26", closeOn)` returns the Fri→Mon move. A Monday-holiday case (a Sunday release before MLK Day) measures to Tuesday. A weekday `""` row still returns null.
- [ ] A settle test with a BRK-style row (reportDate a Saturday, accepted 5 days later at 16:33 ET) stores the Saturday as `"eve"`.

## Test plan
`reaction.test.ts`: weekend, holiday-weekend and weekday-unknown cases. A settle-habits unit test with a recorded BRK.B submissions row. An e2e or sheet test asserting no rx-basis footnote when every unknown-session row falls on a non-trading day.

## Reproduce
```sh
B=https://mutaafaziz.com/metaphases; UA="Mozilla/5.0 Chrome/130"
curl -s -A "$UA" "$B/api/ticker/BRK.B" | python3 -c "import json,sys;d=json.load(sys.stdin);[print(h['date'],h['session'],h['move']) for h in d['history']];print(d['warnings'])"
curl -s -A "you@example.com" https://data.sec.gov/submissions/CIK0001067983.json | python3 -c "import json,sys;r=json.load(sys.stdin)['filings']['recent'];[print(r['acceptanceDateTime'][i],r['reportDate'][i]) for i,f in enumerate(r['form']) if f=='8-K' and '2.02' in r['items'][i]][:4]"
```

## Out of scope
BRK.B's next projected date (Fri Feb 26; the release will likely be Saturday Feb 27). It's labelled as a projection. Weekday "eve" rows with an unknown session.
