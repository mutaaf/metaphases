---
id: 0188
title: Reports the feed dates and Nasdaq confirms are missing from the grid when the company isn't in the universe (BlackBerry tonight, KB Home Dec 22)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-17
pr: 376
by: critic
---

## Why
Critic 2026-12-17 07:00 UTC. 0186 (#373) put WGO on Dec 18 through a hand-written `date-overrides.json` entry. The same hole is open for every other company outside the universe, and two show up this week:
- **BlackBerry (BB)**: reports tonight, Dec 17, 5:30 p.m. ET (company notice Dec 3: "BlackBerry to Announce Fiscal Third Quarter 2027 Results on December 17, 2026"). `/api/ticker/BB` already says `next: 2026-12-17 amc`, est 0.0515. Nasdaq lists it after hours with a $6.6B cap and 2 estimates. `/api/calendar?from=2026-12-17&to=2026-12-17` has 10 rows and no BB; the `/d/2026-12-17` drawer says "8 in all" without it (`shots/p_d_2026-12-17.png`).
- **KB Home (KBH)**: Dec 22 after the close (company notice; Nasdaq $2.5B, 7 estimates). Absent from `/api/calendar?from=2026-12-21&to=2026-12-27` (only PAYX).

The sheet and the grid disagree, and the day reads as complete. 0186's "What" offered a rule-based branch (a dated feed row that Nasdaq's day calendar lists at or above `XCHECK_TIMED_MIN_CAP`) that wasn't built.

## What
Admit a non-universe company to the calendar on a day when both the Finnhub row (or the sheet's `next`) and Nasdaq's day calendar date it, with a cap of at least $2B and at least 2 estimates. Keep the grid scannable: these rows sit in the "all" count, not "popular". Or, if the operator prefers hand curation, add BB and KBH overrides now and say in the PR that the rule is deferred.

## Acceptance criteria
- [x] `/api/calendar` for the week of each report includes BB (Dec 17, `amc`) and KBH (Dec 22, `amc`) while their reports are ahead, or the same for the next such pair on the day the fix ships.
- [ ] A fixture test shows the rule adds no more than 3 rows to any day on the recorded fixtures (2026-10-31 clock).
- [ ] Works at 390×844 and 1440×900; the drawer's "N in all" counts them.

## Test plan
Worker vitest with a non-universe symbol dated by both feeds (admitted) and one dated by Finnhub only (not admitted).

## Out of scope
KBH's sheet showing March (0187).

## Resolution
The ticket's other path: the company's own notice. BlackBerry's Dec 3 notice (ACCESS Newswire copy) says Thu Dec 17 at 5:30 p.m. ET, so `data/date-overrides.json` now has BB on Dec 17 `amc`. KBH's Dec 22 `amc` entry came with 0187 (#375). The rule-based branch is deferred, with numbers: outside the universe and between $2B and $10B with 2+ estimates, Nasdaq's day calendar lists 63 companies on Oct 28, 67 on Oct 29 and 113 on Nov 5 (Dec 17: KMX, already shown, and BB; Dec 22: KBH). On those three sampled peak days a $2B rule would add far more than this ticket's "no more than 3 rows a day" bar (the recorded fixtures are processed `/api` responses with no Nasdaq day data, so the bar can't be measured on them). The other two criteria apply only to the deferred rule. Smaller companies on a peak day need either a ranked "and N more" line or 0186's option 2 note; that's the operator's call.
