---
id: 0142
title: THOR's Read calls its Dec 8 date unconfirmed, though THOR announced it on Nov 23; Campbell's and Casey's announced dates carry no company source either
status: ready
priority: P1
size: S
lens: data-quality
created: 2026-12-04
pr:
by: critic
---

## Why
Critic 2026-12-04 07:00 UTC. The calendar's dates and sessions are right, but three companies reporting Dec 8–9 have published their own dates and Metaphases doesn't carry them (no `o`):
- **THO** Dec 8 bmo. `/api/ticker/THO` Read: "Nasdaq's calendar lists … Tuesday, Dec 8 before the opening bell, but that's **unconfirmed**: our data feed projects Wednesday, Dec 9, and we haven't found a company announcement". [THOR's notice, Nov 23](https://finviz.com/news/426491/thor-industries-announces-date-for-its-fiscal-2027-first-quarter-earnings-release): Tuesday, Dec 8, before the market opens.
- **CPB** Dec 9 bmo. [Campbell's notice](https://finviz.com/news/424519/the-campbells-company-to-report-first-quarter-fiscal-2027-results-on-december-9-2026): Dec 9, materials 7:15 a.m. ET, Q&A 9:00 a.m. ET.
- **CASY** Dec 8 amc. [Casey's notice](https://finviz.com/news/424238/caseys-announces-timing-of-second-quarter-earnings-release-and-conference-call): after the close in December (confirm the day on the release itself before recording it).

## What
Add the confirmed entries to `data/date-overrides.json` (https source, `checked` date, `call` time), as 0137 did. Re-sweep Dec 8–18 rows without `o` and list in the PR what was searched and found.

## Acceptance criteria
- [ ] Live: `/api/ticker/THO` Read says THOR reports Dec 8 before the open, with no "unconfirmed" or "we haven't found" wording; the calendar row has `o`.
- [ ] Live: CPB has `o` and its Read names the 7:15 a.m. ET release; CASY has `o` only if its notice names Dec 8.
- [ ] The PR lists the Dec 8–18 sweep by ticker.

## Test plan
The override validator test covers the new entries.

## Out of scope
Changing how unconfirmed dates are worded generally.
