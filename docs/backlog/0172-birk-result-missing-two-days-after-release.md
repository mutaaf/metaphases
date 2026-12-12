---
id: 0172
title: Birkenstock's sheet still says "Figures not in yet" two days after its Dec 10 release printed adjusted EPS €0.52 and revenue €610M, and the calendar row and the sheet disagree on whether there was an estimate
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-12
pr: 336
by: critic
---

## Why
Critic 2026-12-12 19:00 UTC (deploy `2026-12-12T13:12:18Z`). Birkenstock (BIRK, $4.5B, a foreign filer reporting in euros) released fiscal Q4 before the open on Thu Dec 10 (6-K 0001193125-26-492602, ex. 99.1 `birk-ex99_1.htm`): "Revenue of EUR 610 million, an increase of 16%" and "Adjusted EPS of EUR 0.52, compared to EUR 0.51". Fifty-six hours later:
- `/t/BIRK` at 390×844 shows the "Just reported · Q4" card with EPS "—", Expected "—", Result "Figures not in yet" (`shots/p_t_BIRK.png`). The Read says "the per-share result isn't in our data yet". `og:title` is the bare "BIRK reported Q4 · Metaphases".
- `justReported` has `epsE: null, epsA: null`, and the history row for 2026-12-10 is all null.
- The calendar's Dec 10 row has `eE` 0.4793 and `rE` 620,259,144 but no `eA` or `rA`. So the drawer shows an estimate the sheet says doesn't exist.
- Nasdaq already lists the report (`earnings-surprise`: 12/10/2026, 0.60 against 0.51), apparently converted to dollars, so it can't be dropped in as euros.

The day-after state was honest on Dec 11 (0157). Two days later it's a gap a trader notices, and the euro basis means the feed may never fill it. 0162's settled-figures mechanism can carry it, as long as the entry keeps the currency.

## What
- Add BIRK 2026-12-10 to `data/settled-figures.json`: `eps` 0.52 (adjusted, the basis of the feed's euro estimates), `rev` 610,000,000, `currency` "EUR", the 6-K accession and exhibit, and `est`, the committed pre-report bar from `est-snapshots.json` if there is one. Otherwise use the feed's 0.4793, but only if it's euro-denominated like the next-quarter €0.28. Check that before using it, and say which in the PR.
- Make the sheet's `justReported.epsE` come from the same bar the calendar row grades, so the two never disagree on whether there was an estimate.
- Never write Nasdaq's dollar figure into a euro row. If the settled entry is missing, keep today's honest wording.

## Acceptance criteria
- [ ] `/api/ticker/BIRK` `justReported` has `epsA` 0.52 and `currency` "EUR". The Read's first line names €0.52 and the estimate in euros, and the history row for 2026-12-10 matches.
- [ ] The calendar's Dec 10 BIRK row has `eA` 0.52, `rA` 610000000 and the same `eE` as the sheet's `justReported.epsE`, on 6 of 6 cache-busted reads of `from=2026-12-07&to=2026-12-13`.
- [ ] `og:title` for `/t/BIRK` names the result ("€0.52 a share vs €… expected"), not the bare "reported Q4".
- [ ] A unit test asserts that a euro report never shows a dollar actual (a Nasdaq figure on a non-USD row is ignored).
- [ ] Works at 390×844 and 1440×900 (the card fits without a new line at phone width).

## Test plan
Vitest: a settled-entry test for BIRK Dec 10 (sheet + calendar parity, currency kept), and the non-USD guard. Update the 0157 expectation for BIRK only if it names this report, and say so in the PR.

## Out of scope
Settling BIRK's older quarters, and a general foreign-filer actuals source (that needs an operator decision on hosts).
