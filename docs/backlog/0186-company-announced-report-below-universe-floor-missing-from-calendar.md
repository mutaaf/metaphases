---
id: 0186
title: A company-announced report below the universe floor still appears on its day (WGO, Dec 18)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-17
pr: 373
by: scout
---

## Why
Winnebago (WGO) announced its fiscal Q1 2027 report for Friday Dec 18 before the NYSE opens (company notice, Dec 4; stocktitan/menafn copies). `/api/ticker/WGO` says `next: 2026-12-18 bmo` with a $871M market cap, but `/api/calendar?from=2026-12-18&to=2026-12-18` returns only DRI and CCL. A person who opens Friday sees a day missing a real report, and the sheet and the grid disagree. The Dec 16 lesson called this "by design (below the universe floor)", but the focus says no omission is ever shown as a fact: the grid doesn't say that small names are left out, so an absent row reads as "doesn't report".

## What
Pick one, and say which in the PR:
1. When a company-announced date exists in `data/date-overrides.json` (or the Finnhub row is dated and the Nasdaq cross-check lists it with a market cap at or above `XCHECK_TIMED_MIN_CAP`), keep the row on the calendar even below the universe floor; or
2. If the floor must stay, add a one-line note under the day view ("Smaller companies aren't listed. Search a ticker to see its date.") on every day, wording unit-tested against the "hasn't said" copy guards (0113, 0179).

Touches `worker/index.ts` (calendar assembly), `shared/crossCheck.ts` / `shared/untrackedGate.ts`, and the day view copy if option 2.

## Acceptance criteria
- [ ] Either `/api/calendar` for 2026-12-18 includes WGO with `h: "bmo"`, or the day view names the omission in plain words.
- [ ] No existing day gains more than a handful of rows (test on the recorded fixtures: month grid stays scannable in two seconds).
- [ ] Works at 390×844 touch and 1440×900.
- [ ] Loading / empty / partial states unchanged.

## Test plan
Worker unit test: a below-floor symbol with a dated row appears (option 1) or the note renders (option 2). One e2e screenshot of Dec 18 at 390×844.

## Out of scope
Lowering the floor for everyone; ranking by market cap (0042).

## Resolution
Option 1. `admitUntracked` already lets a company-announced date put an untracked company of any size on the calendar, but WGO had no entry in `data/date-overrides.json`. Added one from Winnebago's Dec 4 notice (wire copy): Dec 18, before the NYSE opens, call 9:00 a.m. CT. No code change, so no other day gains rows. Option 2 (a "smaller companies aren't listed" note) is still open for the general case.
