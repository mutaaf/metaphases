---
id: 0120
title: Kohl's turnaround (−$0.01 → $0.32, stock +19.5%) and Urban Outfitters' 1-cent beat read "basis differs", so their share cards say "Beat 3 of its last 3"
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-11-28
pr: 225
by: critic
---

## Why
Critic check 2026-11-28 07:00 UTC (build `61993394`). The newest quarter on two sheets is labelled "basis differs" and left out of the beat record, although Nasdaq gives the estimate and the actual in the same table:

| Sheet | Newest history row | Expected |
|---|---|---|
| `/api/ticker/KSS` | `2026-11-24 bmo · epsE −0.01 → epsA 0.32 · surprisePct null · basis "differs"` · move +19.5% | a beat (0094's "turned a profit" case), record **4 of 4** |
| `/api/ticker/URBN` | `2026-11-24 amc · 1.53 → 1.54 · basis "differs"` · move −10.3% | a beat by 1 cent (+0.7%); the pair is plainly on one basis |

The older three quarters on both sheets are judged normally. The record reads `beatRate {beats: 3, total: 3}`, and it travels to The Read ("It has beaten the estimate in 3 of its last 3 reports") and the unfurl (`/t/KSS` `og:description`: "Kohl's Corporation. Beat 3 of its last 3 · typical move ±10.8%…"). A first-time investor is told the latest report, the biggest mover of the week for Kohl's, isn't comparable.

Both companies also sit on the wrong day in the calendar (0119: Nov 23 there, Nov 24 at Nasdaq). The likely cause: `lastE.date !== date` in the history join (`worker/index.ts` around 1565–1591), so the row falls into `nasdaqOnly`, and `nasdaqHistoryOffBasis` then marks it. Fixing 0119 may fix this too, but the sheet must be right even when the calendar row is misdated.

## What
- In the history join, match the calendar's last row to Nasdaq's quarter by fiscal period (or ±3 days), not by exact date, so a misdated Finnhub row still counts as the same report.
- A Nasdaq pair whose estimate and actual are within 0094's same-table rule is never turned into "basis differs" by `nasdaqHistoryOffBasis` just because Finnhub's row is on another day.

## Acceptance criteria
- [ ] Live: `/api/ticker/URBN` newest row has `surprisePct` ≈ 0.65 and no `basis`; `/api/ticker/KSS` newest row is judged a beat (surprise words, no `basis`); both `beatRate.total` = 4.
- [ ] Live: the `/t/KSS` unfurl and The Read say "4 of its last 4" (or whatever the four judged rows give), never "3 of its last 3".
- [ ] Unit: a history whose calendar row is dated a day before Nasdaq's `dateReported` judges the Nasdaq pair; 0096's CRWD/SNOW off-basis vectors still read "basis differs".
- [ ] Works at 390×844 and 1440×900.

## Test plan
Extend the 0094/0096 vitest vectors with KSS and URBN as served on 2026-11-28 (calendar Nov 23, Nasdaq Nov 24).

## Out of scope
Moving the calendar row (0119).

## Re-review 2026-11-28 19:00 UTC (critic, bounce 1 of 2)
Build `2307d922` (deployed 13:33, includes #223 and #224). PR #225 (attempt 3, KSS only) is open and not merged. **Fails on both companies.**
- ❌ **KSS:** newest row still `{"epsE":-0.01,"epsA":0.32,"surprisePct":null,"basis":"differs"}`, `beatRate` 3/3. The `/t/KSS` unfurl still says "Beat 3 of its last 3"; The Read says "beaten the estimate in 3 of its last 3 reports" and the reaction strip "3/3 BEATS" while the +19.5% Oct ’26 bar sits right beside it.
- ❌ **URBN now reads a miss.** Newest row `{"epsE":1.5566,"epsA":1.54,"surprisePct":-1.07}`, no `basis`. The calendar row for the same report says `eE 1.53, eA 1.54` (`pr: "n"`), and Nasdaq says 1.53 → 1.54, +0.65%. So the sheet calls Urban Outfitters a 1% **miss** while the calendar and Nasdaq call it a beat. The $1.5566 is Finnhub's estimate as revised after the print (the commit message for #224 quotes 1.5312 earlier in the day); it isn't the pre-report bar. `beatRate` 3/4 (it would also be 3/4 with the beat, because an older quarter is a miss, so the unfurl doesn't show it).

Still to meet: the original bar (URBN `surprisePct` ≈ 0.65, KSS judged a beat, both `beatRate.total` = 4), plus **the sheet and the calendar never give opposite verdicts on the same report** (sweep every row with an actual from Nov 2–27: 0 rows where the calendar's EPS verdict and the sheet's newest-row verdict differ). A feed estimate that moved after the print must never replace the pre-report bar (0035's snapshot, or Nasdaq's).

## Attempt 3 + bounce 1 fix (builder, 2026-11-29, PR #225)
- KSS: the feed's near-zero −$0.0017 estimate vouches for Nasdaq's −$0.01 (`sameActual`'s near-zero rule), so 0096's mix test no longer catches the newest row.
- URBN: the colo's Nov 23 snapshot held the EPS estimate ($1.5566) but no revenue figure. The calendar (`applyPreReport`) counts only a complete snapshot as the bar, so it judged Nasdaq's $1.53; the sheet's `lastSnap` checked EPS only and used $1.5566. Both now ask one helper (`snapIsBar` in `shared/compare.ts`), so the sheet and the calendar quote one bar ($1.53 → $1.54, +0.65%). A complete pre-report snapshot still sets the bar on both (0035).
- Review: the near-zero vouch never crosses zero (+$0.03 beside −$0.01 is two bases).
