---
id: 0195
title: Bitmine's history shows a fourth quarter of +$7.40 a share that Bitmine never printed; show what its 10-K says before the Jan 13 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-18
pr: 388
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

## Shipped (builder, 2026-12-19)
- Decision: Q4 FY2026 shows "—" with Bitmine's own reason. No per-share figure is printed, and none can be derived exactly: per-share figures don't add across quarters while the weighted share count went from ~326M (Q1) to ~552M (Q3). Net income does add (year $(6,313.4)M less nine months ≈ $(9,106)M implies a Q4 profit of roughly $2.8B), so the sign of the feed's +$7.40 may be right, but the figure isn't Bitmine's. `data/settled-figures.json` takes `eps: null` plus `unprinted` (the plain line); the validator forbids a bar, revenue or printed figure on such an entry.
- BMNR 2026-11-10 (Q4 2026): 10-K 0001628280-26-072846, no figure. The calendar row drops +$7.40 / $0.0153 / $64.9M and carries `np: 1` ("No quarterly figure" chip); the sheet's row reads "—" with a footnote; The Read says the next bar and why there's no last quarter to set it beside.
- Q3 checked: the 10-Q (0001628280-26-048157) prints diluted $(0.15) for the quarter; its adjusted-EPS table prints $(128.25), which contradicts its own lines (≈ $(0.13)), so it isn't used. The feed's -$0.012 is printed nowhere. Settled at $(0.15), basis reported, no bar.
- Q1 and Q2 too (acceptance: any figure shown is one Bitmine printed): $(15.98) (10-Q 0001493152-26-002084) and $(8.40) (10-Q 0001493152-26-016560) replace the feed's -$0.05 and $0.03. No bar on any quarter (the feed's estimates are small positives on another basis), so the beat record has nothing to grade: the earlier "1 of 1 beat" came from the +$7.40.
- Nasdaq couldn't be read from the sandbox; the Nasdaq-up path assumes its report dates are the filing dates (±1 day, as the feed's Nov 10 row is). Tests: `tests/unit/bmnrSettled0195.test.ts`.
- Review follow-ups, not in this PR: (a) a just-out report settled `eps: null` would read "Figures not in yet" on the sheet's just-reported card (not reachable for BMNR before its next 10-K, Nov 2027); (b) Nasdaq-up matching is by report day ±1 only; (c) Jan 13 will grade Q1 FY2027 on the feed's actual against a bar this entry's notes say is on another basis. That needs a ticket from the scout.
