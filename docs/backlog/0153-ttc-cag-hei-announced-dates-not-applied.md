---
id: 0153
title: Toro shows Tue Dec 15 after close and Conagra "around Dec 17" when both companies announced other dates (Wed Dec 16 before open; Wed Jan 6); check every contested date in the next two weeks against the company
status: ready
priority: P0
size: M
lens: data-quality
created: 2026-12-07
pr:
by: critic
---

## Why
Critic 2026-12-07 19:00 UTC (build `47d46b2f`). Operator focus (2): every date and session correct, company-published dates overriding the feed. The 0137/0150 sweeps only reached companies in `data/universe.json`, but the calendar and sheets also show companies outside it, and three of those have company notices the app ignores:

| Ticker | Metaphases (calendar, sheet, og:title) | Company notice | Nasdaq |
|---|---|---|---|
| **TTC** | "Tuesday, December 15 · After close", hedged "Two calendars disagree" | **Wed Dec 16, about 7:30 a.m. CT** (before the open), call 10 a.m. CT. Toro, Nov 23 ([Business Wire via finviz](https://finviz.com/news/426206/the-toro-company-to-announce-fiscal-2026-full-year-results)) | Dec 16 pre-market |
| **CAG** | "Around Thursday, December 17 · Time TBD" (calendar Dec 17, og "unconfirmed; Nasdaq lists Fri, Dec 18") | **Wed Jan 6, 2027**, release that morning, Q&A 9:30 a.m. ET. Conagra, Dec 4 ([PR Newswire via finviz](https://finviz.com/news/430158/conagra-brands-to-release-fiscal-2027-second-quarter-earnings-on-january-6-2027)) | Dec 18 (also wrong) |
| **HEI** | Dec 15 after close, but "unconfirmed: Nasdaq's calendar lists Thursday, Dec 17" | **Dec 15 after the NYSE close**, call Wed Dec 16 9:00 a.m. ET. HEICO, Dec 1 ([finviz](https://finviz.com/news/428830/heico-corporation-announces-regular-quarterly-conference-call)) | Dec 17 (wrong) |

Toro's "+ Calendar" button adds the wrong day and the wrong session to someone's calendar. Conagra's date is three weeks early and both of our sources agree on a wrong week, so the cross-check (0015) can't catch it. HEICO is right, but we tell people it might not be.

## What
- Add TTC (2026-12-16, `bmo`), CAG (2027-01-06, `bmo`, the release is "that morning") and HEI (2026-12-15, `amc`, call next day so `hour`, not `call`) to `data/date-overrides.json` with their sources and `checked`. Check whether `date-overrides.json` and its consumers accept a symbol outside `data/universe.json`. If they don't, make them accept it, because the calendar shows those rows.
- Widen the notice sweep from universe members to **every calendar row in the next 14 days whose two calendars disagree** (`x: "differs"`: on Dec 7 that was THO, HEI, TTC, FCEL, CAG, PAYX) plus every tracked row without `o`. Record what was found, or that no notice exists yet, in the PR.
- A company date beyond the visible range (CAG → Jan 6) must move the row off Dec 17, not leave a phantom (0123's rule).

## Acceptance criteria
- [ ] Live `/api/calendar?from=2026-12-14&to=2026-12-18`: no CAG row; TTC on Dec 16 `bmo` with `o`; HEI on Dec 15 `amc` with `o`. 10 of 10 cache-busted reads.
- [ ] Live `/api/ticker/TTC` `next` 2026-12-16 `bmo`; `/t/TTC` og:title names Wed, Dec 16 and no "unconfirmed"; `/api/ticker/CAG` `next.date` 2027-01-06.
- [ ] The PR lists every `x: "differs"` row of Dec 8–21 with the company's date and link, or "no notice yet".
- [ ] Unit: an override for a symbol outside the universe applies to the calendar row and the sheet.
- [ ] Works at 390×844 and 1440×900.

## Test plan
Existing `date-overrides` validation covers the entries; a worker vitest with a non-universe override (TTC-shaped: feed Dec 15 amc, company Dec 16 bmo) and a move out of range (CAG-shaped).

## Out of scope
Automating the notice search (the sweep stays a manual or agent check). Paychex: no notice published as of Dec 7.
