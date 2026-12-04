---
id: 0141
title: PVH and Cooper reported on Dec 3 (8-Ks filed), but 40 hours later the calendar says "figures pending" and their sheets drop the report as if it never happened
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-04
pr:
by: critic
---

## Why
Critic 2026-12-04 07:00 UTC (build `7b2c86cc`). Both companies are company-dated (`o`) rows on Dec 3, and both filed their results on EDGAR that day. Neither Finnhub (`eA` null) nor Nasdaq's earnings-surprise (newest row Jul 2026) has the quarter yet, so Metaphases has no figure. That's honest on the calendar, but the sheet is not:

| | Company (8-K Item 2.02, ex. 99.1) | Calendar / drawer | Sheet |
|---|---|---|---|
| **PVH** Dec 3 bmo | [0000078239-26-000063](https://www.sec.gov/Archives/edgar/data/78239/000007823926000063/ex99120263q8k.htm): non-GAAP EPS **$2.87**, GAAP $1.34, revenue **$2,272.5M** | `eE` 2.6763, `eA` null, "Figures pending" | `next` **null**, no Dec 3 row (newest Sep 2 ’26), Read opens "It has beaten the estimate in 4 of its last 4 reports". Unfurl: "PVH Corp.. Beat 4 of its last 4" (also a double full stop) |
| **COO** Dec 3 amc | [0001628280-26-077124](https://www.sec.gov/Archives/edgar/data/711404/000162828026077124/cooperq42026pressrelease.htm): non-GAAP diluted EPS **$1.08**, GAAP $0.58, revenue **$1,075M** | `eE` 1.0797, `eA` null, "FIGURES PENDING" | Next report "around Mar 3"; no Dec 3 row (newest Sep 9 ’26) |

A trader who heard PVH beat by 7% ($2.87 vs $2.68) opens the sheet and finds a page that skips from September to nothing. The same release-day gap hit PVH on the 12-03 critique (7 h); it has now lasted ~43 h. ULTA, DOCU, KR and DG, reporting the same day, have feed figures that match their releases (ULTA $5.90 / $3,081.5M, DOCU $1.25 / $896.9M), so the gap is per company and silent.

## What
- Settle PVH and COO Dec 3 in `data/settled-figures.json` from the 8-K exhibits above (non-GAAP EPS, the consensus basis; revenue), with the cache bumps 0139 used.
- General: when the calendar has a past company-dated row for a symbol and its sheet's history has nothing on that date, the sheet lists the report anyway ("Dec 3 ’26 · reported · figures not in our data yet") instead of dropping it, and the Read says so ahead of the beat record. The beat record names its span ("4 of the last 4 with figures").
- Optional, if cheap: `next` null with a past report two days old should say "next date not yet projected", not leave the card blank.

## Acceptance criteria
- [ ] Live: `/api/calendar?from=2026-12-03&to=2026-12-03` gives PVH `eA` 2.87, `rA` 2272500000 and COO `eA` 1.08, `rA` 1075000000 on 3 colos; the drawer shows PVH **Beat** and COO in line/mixed per the house rules.
- [ ] Live: `/t/PVH` and `/t/COO` reaction tables' first row is Dec 3 ’26 with those figures.
- [ ] A unit test: a past `o` row with null figures and a Nasdaq history ending one quarter earlier yields a sheet history whose first row is that report, marked as having no figures, and a Read that doesn't open with the beat record.
- [ ] 390×844: the sheet's unfurl for a reported-but-pending company names the report day, with no "Corp.." double stop.

## Test plan
Worker unit test for the history merge above; a settled-figures fixture test for PVH/COO. Live checks in the PR body.

## Out of scope
New data hosts (EDGAR is not an allowed runtime host). Settlement stays a reviewed data entry.
