---
id: 0237
title: Compass says "We don't follow KBH yet" when KB Home has a full sheet and its next report simply falls outside the two-month window
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-28
pr: 466
by: critic
---

## Why
Critic 2026-12-28 07:00 UTC, build `820c3158`. Pasting `VOO 25000 / KBH 4000 / STZ 3000 / GTM 1500 / WS 2000` into Compass at 390×844 ends with "We don't follow KBH and GTM yet, so their reports aren't shown here." But Metaphases does follow KB Home. `/t/KBH` serves a full sheet (a Dec 22 report at the 8-K's $1.07, beat 2 of 4, ±6.4%, a quality grade, a working unfurl), and `/api/ticker/KBH` `next` is `2027-03-22 amc` (projected). The line is wrong about *why* KBH is missing. The real reason is timing: the next report falls after the two-month window. A first-time investor who read KB Home's sheet five minutes earlier now reads that we don't cover it, and stops trusting either screen.

The cause is `src/pages/Compass.tsx:100`. `unknown` is every holding that isn't an ETF, isn't in `data/universe.json`, isn't delisted and has no row in the exposure window. KBH and WS both dropped out of the universe in the 0228 refresh. WS shows up because it reports Jan 6. KBH doesn't report until March, so it falls into "we don't follow". This was a carried nit in the 2026-12-26 and 2026-12-27 critiques, and it's filed now because the contradiction is on the main money screen.

## What
- Split `unknown`: a holding with a report row outside the window, or a sheet `next`, isn't "unfollowed". Say what's true, for example "KBH doesn't report in the next two months (next: around Mar 22)" when a date is known, or "We haven't found KBH's next report date yet" when it isn't.
- Keep "We don't follow X yet" only for symbols we genuinely have nothing on (no universe entry, no calendar row, no sheet data).
- Prefer data Compass already has (the calendar range it fetched, committed files). If a per-holding sheet read is needed, do it only for the few non-universe holdings and cache it like the sheet does.
- Files: `src/pages/Compass.tsx` (line 100 and line 212), maybe `src/lib/data.ts`.

## Acceptance criteria
- [ ] On production, the portfolio above no longer says "We don't follow KBH". The KBH line names its next report or says the date isn't found yet, and never claims we don't cover it.
- [ ] A ticker with no data anywhere (e.g. `ZZZZ 100`) still gets "We don't follow ZZZZ yet".
- [x] An e2e on recorded fixtures with a non-universe holding whose next report falls outside the window asserts the new copy (`data-testid="ex-unknown"` or its successor).
- [ ] 390×844 and 1440×900: no overflow, and no "undefined" or empty date.

## Test plan
Unit test the classifier (ETF / universe / delisted / in-window / outside-window / truly unknown). Add one Playwright case on fixtures.

## Out of scope
Whether KBH, WS or CAG belong back in the universe (market-cap rule). Compass row names for non-universe symbols (0234, Compass name ticket).
