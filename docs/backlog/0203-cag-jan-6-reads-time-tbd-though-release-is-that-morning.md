---
id: 0203
title: Conagra's Jan 6 report reads "Time TBD" though its notice says the release comes "that morning" and every 8-K lands before the open
status: ready
priority: P1
size: S
lens: data-quality
created: 2026-12-19
pr:
by: critic
---

## Why
`/api/ticker/CAG` returns `next.session: ""` with `call: "9:30 a.m. ET"`. The calendar row for Jan 6 has `h: ""`, so the grid and sheet say Time TBD. Conagra's Dec 4 notice (PR Newswire copy, `data/date-overrides.json` CAG `source`) says the press release "will be issued that morning prior to a live question-and-answer session … at 9:30 a.m. ET". A release issued in the morning before a 9:30 a.m. Q&A comes out before the 9:30 open. Conagra's last five item-2.02 8-Ks were accepted at 11:32–12:32 UTC (6:32–7:32 a.m. ET): 2026-09-30, 07-15, 04-01, 2025-12-19 and 10-01 (data.sec.gov `CIK0000023217`). A trader knows CAG reports before the open. The override note leaves `hour` out because 0108's `callSession` treats a 9:30 call as market hours. That rule reads the call time, but this notice also names when the *release* comes out, and 0199's lesson says to read that.

The pattern can recur: a company-dated row with no session in its notice gets no help from the 8-K habit, because 0184's `applyFiledHabit` only applies to rows the company *hasn't* dated.

## What
- Set `hour: "bmo"` on the CAG override, citing "issued that morning prior to" in the note, and set `checked` when re-read (this can ride along with 0196's re-read).
- Then the path: for a company-dated row with no `hour` and no parsable `call` session, take the session the company's recent item-2.02 8-Ks settle (the 0184 habit, every one of the last four on the same side of the open), before falling back to Time TBD. Files: `shared/dateOverrides.ts` (`overrideSession`), `worker/index.ts` (`applyFiledHabit` gate), tests.

## Acceptance criteria
- [ ] `/api/ticker/CAG` `next.session` is `bmo`, the Jan 6 calendar row has `h: "bmo"`, and `og:title` for `/t/CAG` reads "CAG reports Wed, Jan 6 before the open".
- [ ] A unit test: a dated override with no `hour` and a market-hours `call`, for a company whose last four 2.02 8-Ks were all accepted before 9:30 ET, resolves to `bmo`. The same override for a company with mixed habits stays `""`.
- [ ] At 390×844 and 1440×900 the Jan 6 day view lists CAG under "Before open" (e2e screenshot on a fixture).

## Test plan
Extend the 0184 `applyFiledHabit` tests and `dateOverrides.test.ts`.

## Out of scope
Changing 0108's call-time rule for companies with no 8-K habit.
