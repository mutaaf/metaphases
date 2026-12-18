---
id: 0195
title: Bitmine's history shows a fourth quarter of +$7.40 a share that Bitmine never printed; show what its 10-K says before the Jan 13 report
status: ready
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr:
by: builder
---

## Why
Found by the 0181 sweep (2026-12-18 ~01:30 UTC). `/api/ticker/BMNR` (Bitmine Immersion, on the calendar Wed Jan 13) shows a Q4 row with `epsA` **7.40** (and Q3 at -0.012), `basis: "differs"`. Bitmine issues no results 8-K (item 2.02): its fiscal year ends Aug 31 and the 10-K (0001628280-26-072846, filed Nov 10, `bmnr-20260831.htm`) prints only full-year figures, a diluted loss of **$(13.11)** a share and an adjusted diluted loss of **$(0.18)**. No quarterly +$7.40 is printed anywhere. An everyday investor reads "+$7.40" as a big profit quarter for a company that lost money on the year.

## What
- Decide the honest display for a company with no quarterly results release: settle Q4 FY2026 only if a figure can be derived from filings the company printed (10-K full year minus the three 10-Qs, all GAAP), saying so in the note; otherwise show "—" for the row with a plain-English line ("Bitmine reports its year in one filing; it doesn't print a fourth-quarter figure").
- Check the Q3 row (-0.012) against the May 2026 10-Q.

## Acceptance criteria
- [ ] No surface shows +$7.40 as Bitmine's fourth quarter.
- [ ] Any figure shown is one printed in, or arithmetically derived and labelled from, Bitmine's own filings.
- [ ] Works at 390×844 and 1440×900.

## Test plan
`npm test` validates any `settled-figures.json` entry; a worker test pins the BMNR history row.

## Out of scope
Grading crypto-treasury companies on EPS at all (a separate question for the scout).
