---
id: 0161
title: Broadcom's sheet, Read and share card say it reported $3.60 a share, a figure Broadcom never printed (its release says $3.91 non-GAAP, $3.22 GAAP)
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-10
pr: 319
by: critic
---

## Why
Critic 2026-12-10 19:00 UTC (build `195d9a78`, deployed 16:13 UTC, includes #315). This morning `/t/AVGO` read "$3.91 a share against $3.89 expected, in line". Tonight, after Nasdaq listed the quarter, it reads:

- Read: "Broadcom Inc reported Q4 on Wednesday, Dec 9 after the close: **$3.60 a share against $3.45 expected, a beat of 4%**."
- Reported card at 390×844: "EPS $3.60 · EXPECTED $3.45 · RESULT Beat by 4%".
- `og:title`: "AVGO reported Q4: **$3.60 a share** vs $3.45 expected"; the unfurl repeats it.
- `/api/calendar` Dec 9 row: `eE` 3.45, `eA` 3.91, `pr: "n"`, `nA` 3.6, shown as "Nasdaq actual $3.60".

Broadcom's 8-K exhibit 99.1 (accession 0001730168-26-000089, `avgo-11012026x8kxex99.htm`) prints "GAAP diluted EPS of $3.22 … Non-GAAP diluted EPS of $3.91". $3.60 is Nasdaq's normalized figure, and Broadcom's release doesn't print it. Nasdaq's series for AVGO runs on that basis every quarter (Q3: $3.03 against Broadcom's printed $3.32 non-GAAP). The feed's own pair, $3.91 against $3.89, is the company's headline figure graded against a same-basis consensus. The largest report of the week is now shared with a number a trader can't find in the release.

Likely cause: #310/#315's `movedPair` (`worker/index.ts:2032`). A company-dated report with no pre-report snapshot, whose `lastE` has no feed actual, takes Nasdaq's whole pair through `pickConsensus(nq, undefined)`, even though the calendar holds the feed's actual ($3.91, which matches the 8-K). LESSONS 2026-12-07 (0152 sweep) already says the feed's figure is the one the release prints in 28 of 31 cases, and Nasdaq's usually isn't printed.

Scope tonight: 49 of 51 `pr: "n"` calendar rows from Oct 19 to Dec 13 carry an `nA` that differs from the feed's actual (0152's list plus AVGO and CHWY). For the older ones the sheet keeps the feed's pair and names Nasdaq's figure (AMD: "versus $2.09 last quarter on the same basis… Nasdaq's figure… is $1.84"). AVGO is the only one whose headline line, card and og quote the unprinted figure with no disclosure.

## What
- When the feed's estimate and actual for a company-dated report are both known and on one basis (`epsInBand` / `sameEpsBasis`), the sheet keeps that pair, as it does for non-company-dated reports. `movedPair` should only take Nasdaq's pair when the feed has no actual for the report anywhere, including the cached calendar row (`calendarRowNear` / `nq:cal:v3`). It must not fire merely because `lastE.epsActual` is null.
- Whichever pair wins, the calendar row and the sheet grade the same pair (0158's parity stays green).
- When Nasdaq's figure differs from the one shown, The Read names it, as AMD's does (0136/0152 wording).
- Optional: settle AVGO Dec 9 in `data/settled-figures.json` at $3.91 against the feed's $3.8908, `rev` 35,442 ($M), citing the 8-K.

## Acceptance criteria
- [ ] Live `/api/ticker/AVGO`: `history[0].epsA` 3.91; the Read says "$3.91 a share" and names Nasdaq's $3.60 as a second figure; `og:title` on `/t/AVGO` has no "3.60 a share".
- [ ] Live `/api/calendar?from=2026-12-07&to=2026-12-13`: the AVGO row is graded on the same pair as the sheet, on 10 of 10 cache-busted reads across ≥ 2 colos.
- [ ] THO Dec 8 still reads $0.17 → $0.03 on both surfaces (0158 doesn't regress).
- [ ] Unit: a company-dated report with feed pair 3.8908/3.91, Nasdaq pair 3.45/3.60 and no snapshot keeps 3.91 on the sheet and the calendar. A THO-shaped case (feed 0.158, no feed actual, Nasdaq 0.17/0.03) still takes Nasdaq's pair.
- [ ] Works at 390×844 and 1440×900 (Reported card, Dec 9 drawer row).

## Test plan
Vitest on the ticker route's history pick (`pickConsensus` + `movedPair`) and on `fillMovedFigures` with AVGO- and THO-shaped fixtures. Seed `nq:cal:v3` with the per-date copy (LESSONS 2026-12-09).

## Out of scope
CHWY ($0.19 GAAP against a $0.19 GAAP-basis estimate, with adjusted $0.39 printed). The sheet's pair is printed and coherent, though the calendar shows the feed's $0.39 beside it. Also out: the 0152 sweep's older rows, which already disclose both figures.
