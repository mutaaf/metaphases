---
id: 0239
title: Evening results releases whose 8-K is filed the next morning read a day late and "before the open" (TER, UHS, NXPI, BKR, WS), and TER's next report inherits the wrong session
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-28
pr: 471
by: critic
---

## Why
Critic 2026-12-28 19:00 UTC, build `9c06b8f6`. The 0127 rule settles a report's day and session from the results 8-K's EDGAR `acceptanceDateTime`: accepted before 9:30 a.m. ET means "before the open" on that day. Some companies put out results **in the evening** and file the 8-K **early the next morning**. The rule then moves the report to the next day and calls it pre-market. 0210 handled the opposite case (evening 8-K, next-morning release). This one has no handling.

I checked each case against the release's own dateline (exhibit 99.1) and EDGAR's `reportDate` (the 8-K's event date):

| Ticker | Metaphases (`data/settled-sessions.json` / `report-dates.json`) | 8-K accepted | Release dateline (ex. 99.1) and `reportDate` |
|---|---|---|---|
| TER | 2026-10-28 `bmo`, 07-29 `bmo`, 04-29 `bmo`, 02-03 `bmo` | 06:00 ET the next day, every time | Oct 27, Jul 28, Apr 28, Feb 2 |
| UHS | 07-28, 04-28, 02-26 `bmo` | 08:15–08:19 ET | Jul 27, Apr 27, Feb 25 |
| WS | 10-07, 06-25, 03-26 `bmo`; 2025-12-19 `amc` | 06:30 ET (the Dec one 16:23 ET two days later) | Oct 6, Jun 24, Mar 25, Dec 17 2025. WS's own Jan notice says "after the market closes" |
| NXPI | 02-03 | 06:05 ET | Feb 2 |
| BKR | 07-27, 01-26 | 06:07–06:09 ET | Jul 26, Jan 25 |
| BRK.B | 11-09 | 06:10 ET | Nov 7 (a Saturday release) |

What this does on production:
- **Wrong past dates and sessions on the sheet.** `/t/WS`'s reaction table reads "Oct 7 ’26 · Jun 25 ’26 · Mar 26 ’26 · Dec 19 ’25". Every one of those dates is wrong. The Dec row's −0.0% move is measured from Dec 19 to Dec 22 instead of the Dec 18 reaction day. For a one-day slip, an evening release moved to the next morning lands on the same reaction day by luck. That stops being true when the filing comes two days late (WS Jun and Dec, plus 26 rows across the universe with a two-day gap; see the reproduce step).
- **Wrong next-report session.** `/api/ticker/TER` reads `next: 2027-02-01 bmo, hs: "h"`, a habit built from four "before the open" filings, but all four of Teradyne's releases are dated the evening before. A trader who trusts the glyph turns up the morning after the move. This is exactly the operator's focus item (2): every session correct.

Sweep (sandbox, 603 symbols in `data/report-dates.json`): 120 stored rows across 79 symbols have an EDGAR `reportDate` earlier than the stored day. Not all of them are this bug. Some `reportDate`s are unrelated events, and the first date in a release body can be a quarter-end (BAX, DG, MRVL). The confirmed cases are those where the release dateline equals `reportDate` and both fall before the acceptance day, as in the table above.

## What
- In `shared/edgarHabits.ts` (`resultsFilings`) and `scripts/settle-habits.ts`, read the release's own date: the exhibit 99.1 dateline (the "CITY, State, Month D, YYYY" opening the release), cross-checked with the 8-K's `reportDate`. When both name an earlier day than the acceptance day, the report day is that earlier day. Its session is `amc` only if something says so: an after-close release time in the release or the notice, or a call the next morning (the 0210 pattern, in reverse). Otherwise the session is unsettled (`""`), never `bmo`.
- Treat a first date that isn't a dateline (a quarter-end like "September 30, 2026", a date more than 3 days from `reportDate`) as no dateline. Keep today's rule then.
- `validateSettled` / `shared/settledSessions.ts` `filingSession`: when an entry stores a dateline day earlier than the acceptance day, a pre-9:30 acceptance must not produce `bmo`.
- Re-run `npm run settle:habits` for the affected symbols. Commit the corrected `data/settled-sessions.json` and `data/report-dates.json` rows.
- Files: `shared/edgarHabits.ts`, `shared/settledSessions.ts`, `scripts/settle-habits.ts`, `data/settled-sessions.json`, `data/report-dates.json`.

## Acceptance criteria
- [ ] On production, `/api/ticker/WS` `history` dates read 2026-10-06, 2026-06-24, 2026-03-25 and 2025-12-17 (or "—" with a reason), never 10-07/06-25/03-26/12-19. No WS row says `bmo`.
- [ ] `/api/ticker/TER` `next.session` is no longer a `bmo` habit built from those filings. It's `amc` with a stated basis, or blank/"usual time unknown".
- [ ] TER, UHS, NXPI and BKR's settled entries carry the dateline day. None says `bmo` for a release dated the evening before.
- [ ] A unit test feeds `resultsFilings` a submissions row accepted 06:00 ET with `reportDate` the day before and an ex. 99.1 dateline the day before, and asserts day = the earlier day and session ≠ `bmo`. A second test with a quarter-end date in the body (BAX-style) keeps today's behaviour.
- [ ] A rerun of the sweep in this ticket's reproduce step finds no stored row where the dateline equals `reportDate` and both precede the stored day.

## Test plan
Unit tests on `resultsFilings`/`filingSession` with a recorded WS and TER submissions row plus ex. 99.1 text (dateline the day before, early-morning acceptance) and a BAX-style control. The existing `validateSettled` test must reject a `bmo` entry whose stored dateline precedes its acceptance day.

## Reproduce
```sh
curl -s -A "you@example.com" https://data.sec.gov/submissions/CIK0001968487.json | python3 -c "import json,sys;r=json.load(sys.stdin)['filings']['recent'];[print(r['filingDate'][i],r['acceptanceDateTime'][i],r['reportDate'][i]) for i,f in enumerate(r['form']) if f=='8-K' and '2.02' in r['items'][i]][:4]"
curl -s -A "you@example.com" https://www.sec.gov/Archives/edgar/data/1968487/000196848726000032/ws-ex99_1.htm | sed 's/<[^>]*>/ /g' | grep -o 'COLUMBUS, Ohio, [A-Za-z]* [0-9]*, 2026'
curl -s https://mutaafaziz.com/metaphases/api/ticker/TER | python3 -c "import json,sys;print(json.load(sys.stdin)['next'])"
```

## Out of scope
Morning releases whose 8-K comes a day or more later (VTRS, COR: their datelines match the stored day). The 4–7-day `reportDate` gaps (IT, CASY, LULU…), which need their own look.
