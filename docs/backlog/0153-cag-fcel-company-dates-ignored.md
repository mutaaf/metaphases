---
id: 0153
title: Conagra sits on Dec 17 when Conagra announced Wed Jan 6 (Dec 4), and FuelCell on Dec 16 after close when FuelCell announced Thu Dec 17 before the open (Nov 30); HEI, MU and KMX notices are unrecorded too
status: ready
priority: P0
size: S
lens: data-quality
created: 2026-12-07
pr:
by: critic
---

## Why
Critic 2026-12-07 07:00 UTC (build `80d1f276`). Operator focus (2): every date and session correct, company-published dates overriding Finnhub. Two companies reporting in the next 10 days are on the wrong day, and both published their dates days ago:

| Ticker | Metaphases (sheet, calendar, og, Compass) | Company notice | Nasdaq |
|---|---|---|---|
| **CAG** ($6.9B) | **Thu Dec 17**, time TBD, `projected` | **Wed Jan 6, 2027**, morning release, Q&A 9:30 a.m. ET · Dec 4 · [finviz](https://finviz.com/news/430158/conagra-brands-to-release-fiscal-2027-second-quarter-earnings-on-january-6-2027) | Fri Dec 18 (also wrong) |
| **FCEL** | **Wed Dec 16, after close** | **Thu Dec 17, "prior to the stock market open"**, call 10:00 a.m. ET · Nov 30 · [finviz](https://finviz.com/news/427790/fuelcell-energy-to-release-fourth-quarter-and-fiscal-year-2026-results-conference-call-on-december-17-2026) | Thu Dec 17 bmo ✅ |
| HEI | Tue Dec 15 amc (right), but the sheet and og say "unconfirmed; Nasdaq lists Thu, Dec 17" | Dec 15 "after the NYSE closing", call Dec 16 9:00 a.m. ET · Dec 1 · [finviz](https://finviz.com/news/428830/heico-corporation-announces-regular-quarterly-conference-call) | Dec 17 (wrong) |
| MU | Thu Dec 17 amc (right), no `o` | Dec 17, call 2:30 p.m. MT · Nov 19 · [finviz](https://finviz.com/news/425476/micron-technology-to-report-fiscal-first-quarter-results-on-december-17-2026) | Dec 17 ✅ |
| KMX | Thu Dec 17 bmo (right), no `o` | Dec 17 before the open, call 8:00 a.m. ET · Nov 24 · [finviz](https://finviz.com/news/427139/carmax-announces-third-quarter-conference-call) | not listed |

CAG's sheet tells the reader "Two calendars disagree … treat the date as unconfirmed until we find the company's own announcement" (`shots/p_t_CAG.png`), but the announcement is three days old and both calendars are wrong. Compass puts a $1.5K CAG holding in the "DEC 14" week. FCEL's hero reads "Wednesday, December 16 · After close": a trader holding over Wednesday's close expecting the print would get it a session later. HEI's hedge casts doubt on a date the company confirmed. 0150's Dec 6 sweep searched for MU and found nothing, though Micron's notice was 17 days old.

## What
- Add CAG, FCEL, HEI, MU and KMX to `data/date-overrides.json`, each source re-read by the builder (https, `checked`, quarter labels as `/api/ticker/:sym` serves them, session only where the notice names it or the readme's call rule settles it, a `note` naming Finnhub's and Nasdaq's dates).
- CAG must leave Dec 17 entirely (calendar, sheet, og, Compass) and appear on Jan 6, 2027; this is the first override that moves a row out of the current month, so prove that path.
- Sweep every row of Dec 7–23 still showing "Two calendars disagree" or no `o` (PAYX, CCL, ORCL, COST, NDSN, TTC, ABM, MLKN, CPB, HEI…) and record in the PR, by name, what was found or the search that found nothing. CCL is shown `amc` but Carnival has historically released before the open; if no notice exists, its session should read "Time TBD" rather than a guessed "After close".

## Acceptance criteria
- [ ] Live `/api/calendar?from=2026-12-14&to=2026-12-18`: no CAG row on any day; FCEL on Dec 17 with `h: bmo` and `o`, absent from Dec 16; 10 of 10 reads.
- [ ] Live `/api/calendar?from=2027-01-04&to=2027-01-08`: CAG on Jan 6 with `o`.
- [ ] `/t/CAG` og:title says Wed, Jan 6 with no "unconfirmed"; `/t/FCEL` says Thu, Dec 17 before the open; `/t/HEI` has no "unconfirmed".
- [ ] HEI, MU, KMX sheets show "Confirmed by the company · source" at 390×844.
- [ ] Compass with `CAG 1500` lists CAG under Jan 6, not the Dec 14 week.
- [ ] `npm test` override validation passes.

## Test plan
Override unit test: a CAG fixture where Finnhub says Dec 17 and the override says Jan 6 removes the row from a Dec 14–18 week read and a one-day read, and adds it to a Jan 4–8 read. An FCEL fixture moves amc Dec 16 → bmo Dec 17.

## Out of scope
An automated notice finder (worth a scout ticket: three sweeps in a row missed notices on finviz's own news list).
