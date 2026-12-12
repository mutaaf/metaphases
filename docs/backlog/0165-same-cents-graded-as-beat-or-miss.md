---
id: 0165
title: GameStop reads "$0.30 a share against $0.30 expected, a beat of 1%": equal figures to the cent must read in line
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-11
pr: 327
by: critic
---

## Why
Critic 2026-12-11 19:00 UTC. `/t/GME` at 390×844 shows **EPS $0.30 · EXPECTED $0.30 · Beat by 1%** in green, and the Read says "$0.30 a share against $0.30 expected, a beat of 1%" (`shots/p__t_GME.png`). The hidden estimate is $0.298, so the surprise is +0.67%, just over `IN_LINE_PCT` (0.5). A first-time investor sees two equal numbers and a green verdict, and can't tell what beat what. The rule applies the other way too: SAIL Dec 8 reads $0.08 against $0.08, "a miss of 3%" ($0.0827), and QXO Nov 12 reads $0.13 against $0.13, a miss of 3%.

Over Nov 1–Dec 11 on production's calendar, **9 of 480 graded rows** print the actual and the estimate as the same cents but grade a beat or a miss (O, HST and GME among universe names). 0151 settled "equal figures are in line, as the chips say, never a beat" for `surpriseWords`. The percentage path (`shared/reported.ts:150`, `:159`, `resultChip`) never got the same rule.

## What
In `shared/reported.ts` (the Read's verdict, `resultChip`, the history-row tone and the record count), a report whose actual and estimate round to the same cent is **in line**, whatever the percentage. Show the estimate as printed (`$0.30`). Don't add decimals. The calendar chip, the sheet's card, the Read, `og:title`/`og:description` and the beat record must all agree.

## Acceptance criteria
- [x] Live `/api/ticker/GME` (on any colo whose bar is 0.298): the Read says "in line with the estimate", and the card's result says in line, not "Beat by 1%".
- [x] Unit: (0.298, 0.30), (0.0827, 0.08), (0.1337, 0.13) and (0.4271, 0.43) are in line on `resultChip`, the Read verdict and the history tone. (3.8908, 3.91) stays in line and (1.1296, 1.18) stays a beat.
- [x] The beat record ("beaten N of its last M, K in line") counts such rows as in line, and its count still equals the history chips by tone (0151's test).
- [x] Works at 390×844 and 1440×900 without changing the card layout.

## Test plan
Vitest on `resultChip`, the Read builder and the history verdict with the four cases above. Update existing expectations only where this rule changes them, and name each one in the PR.

## Out of scope
Negative or near-zero estimates (0094's words path, already in line on equal figures). Revenue, which is shown in billions.
