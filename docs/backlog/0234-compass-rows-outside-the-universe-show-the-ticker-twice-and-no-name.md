---
id: 0234
title: Compass's report list names CAG only "CAG / CAG" because Conagra isn't in the universe, though its sheet and calendar row know the name
status: ready
priority: P1
size: S
lens: clarity
created: 2026-12-27
pr:
by: critic
---

## Why
Critic 2026-12-27 07:00 UTC, production. Pasting `AAPL 10000 / STZ 5000 / CAG 4000 / VOO 15000 / KBH 3000` into Compass at 390×844 lists "JAN 06 · CAG · CAG · $4K". Every other row reads ticker and then company ("STZ · Constellation Brands, Inc."). Conagra has been out of `data/universe.json` since the 0228 refresh (633 names, no `CAG`). `src/pages/Compass.tsx:191` names rows with `nameOf(e.s)`, which reads only the universe, so the name line is dropped (`name !== e.s`). But the sheet `/api/ticker/CAG` returns `profile.name` "Conagra Brands, Inc.", and CAG has a company-dated calendar row (Jan 6 `bmo`). A first-time investor sees $4K of their money tied to a bare four-letter code, which is the one row they'd most want spelled out. Any company-dated or held company outside the universe will look the same way (WS, PSMT, MSM and the other January rows, if they're absent).

## What
Give Compass rows a name source beyond the universe, in this order: universe `n`, then a name already carried by the calendar row or a committed data file (`data/report-dates.json` / `data/delisted.json` style), then nothing. Don't add a per-row network call if a committed or calendar-carried name exists. Check how the calendar chip and `ExposureHeader` (line 35, `profile?.name ?? nameOf(s)`) already solve it, and reuse that.
Files (likely): `src/pages/Compass.tsx`, `src/lib/data.ts` (`nameOf`), possibly the calendar row shape in `shared/`.

## Acceptance criteria
- [ ] With the portfolio above on production, the CAG row shows "Conagra" (shortened like the others) under the ticker. No row in the list shows its ticker as its name when the sheet has a `profile.name`.
- [ ] An e2e on recorded fixtures with a holding outside the universe that has a calendar row asserts the row's `.ex-name` text is the company name.
- [ ] Works at 390×844 touch and 1440×900. A symbol with no known name still shows just the ticker (no "undefined", no empty line).

## Test plan
Playwright on the fixtures: seed holdings with one non-universe symbol that reports in the window, then assert `.ex-name`. Unit-test the name fallback order.

## Out of scope
Whether CAG belongs back in the universe (the refresh's market-cap rule). The "We don't follow KBH yet" wording (2026-12-26 nit).
