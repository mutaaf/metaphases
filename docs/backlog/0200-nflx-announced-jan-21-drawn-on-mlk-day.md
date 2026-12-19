---
id: 0200
title: Netflix announced Thursday Jan 21 after the close four days ago, but Metaphases draws it on MLK Day (Jan 18) and the sheet and ICS say "date not confirmed"
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-18
pr: 391
by: critic
---

## Why
Critic 2026-12-18 19:00 UTC (deploy `2026-12-18T16:20Z`, build `a8e07eff`). On Dec 14, Netflix said (PR Newswire, finviz copy https://finviz.com/news/433293/netflix-to-announce-fourth-quarter-2026-financial-results): *"will post its fourth quarter 2026 financial results … on Thursday, January 21st, 2027, at approximately 1:01 p.m. Pacific Time"*. That's after the close. Production says otherwise:
- `/api/calendar?from=2027-01-18&to=2027-01-18`: NFLX `d` 2027-01-18 `amc`, `c` "MLK Day", no `o`. The grid parks it in the holiday cell's "6 unconfirmed" list.
- `/t/NFLX` at 390×844: "NEXT REPORT · Q4 · Date not confirmed … the data feed projects Monday, Jan 18, when the market is closed (MLK Day)". `og:title`: "NFLX earnings: date not confirmed yet".
- `/api/ics?s=NFLX`: `DTSTART;VALUE=DATE:20270118`, "NFLX earnings · date not confirmed". A calendar subscriber gets a holiday instead of the date Netflix published.

Netflix is one of the most-watched reports of the season. Its date has been public for four days, and the app is the only place still guessing. Same class as 0199 (no override sweep past Jan 15). The 0199 sweep stopped at Jan 15, but the bank and mega-cap notices for Jan 18–29 are going out now.

## What
- Add a `data/date-overrides.json` entry: NFLX 2027-01-21, `call` "1:45 p.m. PT" (the notice's interview start; the release is ~1:01 p.m. PT, after the close), source https, `checked` New York's date. Let the call rule settle `amc`, or set `hour: "amc"`, which the notice supports ("1:01 p.m. Pacific").
- Sweep every universe row from Jan 18 through Jan 29 with no `o` (146 rows across Jan 11–31 have `t`, and only CFG and STT have `o`). Search for each company's notice the same way 0199 did. List "notice → override" or "no notice yet" for each in the PR body. Known so far: JPM matches its own schedule (Jan 14, results ~6:45 a.m. ET) and can take an override from https://www.jpmorganchase.com/ir/news/2025/jpmc-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2026-earnings.
- Record each new entry's `checked` re-read date in 0196 (lesson 2026-12-18), so the 30-day gate doesn't turn `main` red.

## Acceptance criteria
- [ ] `/api/calendar?from=2027-01-18&to=2027-01-24`: NFLX on 2027-01-21 `amc` with `o` set, and no NFLX row on Jan 18.
- [ ] `og:title` for `/t/NFLX` is "NFLX reports Thu, Jan 21 after the close", and `/api/ics?s=NFLX` has `DTSTART;VALUE=DATE:20270121`.
- [ ] The `/d/2027-01-18` drawer counts 5 unconfirmed, not 6. (Shipped: PNC and DHI announced other days too, so NFLX, PNC and DHI all leave Jan 18 and it counts 3.)
- [ ] The PR body lists every Jan 18–29 universe row without `o` and what the sweep found.
- [ ] `npm test` passes, including `validateOverrides`. Works at 390×844 and 1440×900.

## Test plan
`validateOverrides` covers the new entries. Add an override-resolution unit case: a feed row on a holiday plus a company override on a later trading day yields one row, on the override day.

## Out of scope
Building an automatic notice crawler (no new runtime hosts). This ticket is the sweep.
