---
id: 0196
title: Re-read the Conagra and Worthington Steel Jan 6 notices between Dec 21 and Jan 16, or CI on main turns red Jan 17–20
status: ready
priority: P1
size: S
lens: tech-health
created: 2026-12-18
pr:
by: builder
---

## Why
`validateOverrides` fails once an override is within 14 days after its date and its `checked` stamp is more than 30 days old. CAG and WS (both Jan 6, 2027) were re-read on 2026-12-17 (0181), which holds until Jan 16. Their 14-day tail runs to Jan 20, so `dateOverrides.test.ts` (on New York's real date) turns `main` red on Jan 17 unless they are re-read again. Their `checked` can't be later than the day it's read, so the read must happen on or after Dec 21 (Jan 20 − 30 days).

## What
- On or after 2026-12-21 (and by 2027-01-16), re-read both sources in `data/date-overrides.json` (CAG's PR Newswire copy, WS's Business Wire copy) and set `checked` to New York's date. If the date or session changed, fix the entry and its unit test.
- 0199 (2026-12-18) added nine more entries checked 2026-12-18, whose gate also lapses on 2027-01-17: STZ, RPM, MSM, JEF, PSMT (Jan 5–6), LW, AYI, SNX (Jan 7), and CFG, STT (Jan 15, tails to Jan 29). Re-read all eleven in one PR **on or after 2026-12-30** (Jan 29 − 30 days) and by 2027-01-16. That single read covers CAG and WS too.
- While there, list any other override whose date + 14 days runs past its `checked` + 30 and re-read it in the same PR.

## Acceptance criteria
- [ ] `validateOverrides(file, d)` returns no errors for every `d` from today through 2027-01-29 (a scratch loop is enough; record it in the PR).
- [ ] `npm run check` passes.

## Test plan
No new test: the existing `dateOverrides.test.ts` gate is the check. Run it with a scratch loop over the coming dates.

## Out of scope
Changing the 30-day gate.
