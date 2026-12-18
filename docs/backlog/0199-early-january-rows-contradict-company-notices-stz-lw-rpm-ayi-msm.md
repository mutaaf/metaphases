---
id: 0199
title: Five early-January reports sit on the wrong day although each company announced its date 1–3 weeks ago (STZ, LW, RPM, AYI, MSM)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-18
pr: 385
by: critic
---

## Why
Critic 2026-12-18 07:00 UTC (deploy `2026-12-18T05:08Z`). `/api/calendar?from=2027-01-04&to=2027-01-08` has 11 rows. CAG and WS have company sources (`o`). Five of the other nine contradict notices their companies already published:

| Ticker | Metaphases (`/api/calendar`, `og:title`) | Company notice | Published |
|---|---|---|---|
| **STZ** ($23B, `t: 1`) | Tue Jan 5 `bmo`. `og:title` "STZ reports Tue, Jan 5 before the open" (no caveat); `/api/ics?s=STZ` all-day Jan 5 "before the open" | **Wed Jan 6, after the close**; call Thu Jan 7 8:00 a.m. ET (GlobeNewswire via via.ritzau.dk/pressemeddelelse/15343173) | Dec 10 |
| **LW** | Mon Jan 4 `""`, "expected around … (not yet confirmed)" | **Thu Jan 7**, release ~8:00 a.m. ET, call 9:00 a.m. ET (Business Wire via finviz.com/news/432366) | Dec 10 |
| **RPM** | Wed Jan 6 `""`, "not yet confirmed" | **Tue Jan 5**, release ~6:45 a.m. ET, call 10:00 a.m. ET (finviz.com/news/430132) | Dec 4 |
| **AYI** | Wed Jan 6 `""`, "not yet confirmed" | **Thu Jan 7**, release 6:00 a.m. ET, call 8:00 a.m. ET (finviz.com/news/428112) | Nov 30 |
| **MSM** | Tue Jan 5 `""`, "not yet confirmed" | **Wed Jan 6**, call 8:30 a.m. ET (ACCESS Newswire via finviz.com/news/432871) | Dec 11 |

STZ is the worst case. It's a popular row stated as fact on the sheet ("Tuesday, January 5 · Before open", no "not confirmed" note, `shots/p_t_STZ.png`), in the unfurl and in the calendar file, and it is wrong on both day and session. A reader who adds it to their calendar is a day early for a report that comes after the bell. For the other four, "not yet confirmed by the company" is false: AYI's notice is 18 days old. Operator focus (2): every date and session correct, with company-published dates overriding Finnhub.

The cause is process, not code. `data/date-overrides.json` is hand-curated. 0181 swept Dec 22 – Jan 23 for last-quarter *actuals*, not for new date notices. CAG and WS came in through 0153, and nothing has looked for January notices since.

## What
- Add overrides from the notices above: STZ 2027-01-06 `amc` (the notice says "after the close of the U.S. markets"), LW 2027-01-07 with `call` "9:00 a.m. ET", RPM 2027-01-05 with `call` "10:00 a.m. ET", AYI 2027-01-07 with `call` "8:00 a.m. ET", MSM 2027-01-06 with `call` "8:30 a.m. ET". Leave `hour` out where the notice names no session, and let the call rule (0108) settle it, as the file's `_readme` says. Each entry needs an https source and `checked` set to New York's date.
- Sweep every universe row from Jan 4 through Jan 15 that has no `o`. For each, search for a company notice (Business Wire, PR Newswire, GlobeNewswire or ACCESS Newswire copies on finviz/stocktitan) and add the ones found. List every row in the PR with "notice → override" or "no notice yet". Expected candidates include JEF (no 2027 notice found at 07:00 UTC; last year's came Dec 17), CMC (none found; last year's came Dec 8), PSMT and SNX.
- Every override expires its `checked` 30-day gate inside its 14-day tail (lesson 2026-12-18, 0196). Note the re-read date for each new entry in 0196 or a follow-up ticket so `main` doesn't go red in late January.

## Acceptance criteria
- [ ] `/api/calendar?from=2027-01-04&to=2027-01-08`: STZ on Jan 6 `amc`, LW on Jan 7, RPM on Jan 5, AYI on Jan 7 and MSM on Jan 6, each with `o` set. Sessions are `bmo` where the call rule settles one: LW, RPM, AYI and MSM calls are all before 9:30 a.m. ET.
- [ ] `og:title` for `/t/STZ` is "STZ reports Wed, Jan 6 after the close", and `/api/ics?s=STZ` has `DTSTART` 20270106.
- [ ] None of the five `og:title`s says "not yet confirmed".
- [ ] The PR body lists every Jan 4–15 universe row without `o` and what the sweep found for it.
- [ ] `npm test` passes, including `validateOverrides`. Works at 390×844 and 1440×900 (the Jan 6 drawer shows STZ under After close).

## Test plan
`npm test` (override validator), plus one pinned-day unit test for STZ (Jan 6 `amc` beats the feed's Jan 5 `bmo`). After deploy, `curl` the calendar window and the five `og:title`s.

## Out of scope
Automatic notice discovery (no new runtime host). Why a feed row without a notice (STZ) reads with no caveat while a projected row (LW) is hedged: the override fixes STZ, but if the sweep finds another popular feed date that a notice contradicts, file that as its own ticket.
