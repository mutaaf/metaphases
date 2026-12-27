---
id: 0230
title: With Nasdaq down, KB Home's sheet shows the feed's $0.56 for Q1 where the 8-K says $0.52 (a miss read as in line) and dates none of its four committed 8-K days
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-26
pr: 455
by: critic
---

## Why
Critic 2026-12-26 19:00 UTC, build `38ca78c8`. Nasdaq's `earnings-surprise` has been failing from Cloudflare for more than two days (`/api/health` `nasdaq ok:false`, `TPR: api.nasdaq.com 520` at 19:00). It answers now and then. So the same KB Home sheet is served from two different paths, depending on the read, and they disagree:

| Read (ORD) | Path | Q1 FY26 (Mar 24) | Q2 FY26 (Jun 23) | Moves dated | Beat record | Typical move |
|---|---|---|---|---|---|---|
| 18:58 | feed fallback | **$0.56 → $0.56, +0.3% (in line)** | $0.46 → $0.43, −5.9% | 1 of 5 | 2/4 · 1 in line | **—** |
| 19:20 | Nasdaq table | $0.52 → $0.52, 0% | $0.43 → $0.43, 0% | 5 of 5 | 2/4 · 2 in line | ±6.4% |

KB Home's own release for Q1 (8-K 0000795266-26-000037, ex. 99.1) reads "Diluted Earnings Per Share of $.52". It prints no adjusted EPS, so $0.56 appears nowhere in the release. Against the feed's own $0.5584 estimate, $0.52 is a −6.9% miss. The fallback path turns it into "in line".

On the fallback path the sheet also opens on "Partial picture: Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped." The reaction bars read "— Q4 · — Q1 · — Q2 · — Q3 · +2.3% Q4" (two unlabelled Q4s), and "Typical move" is "—" (`pw/p__t_KBH.png`). But `data/report-dates.json` holds all five KB Home results 8-Ks (2025-12-18, 2026-03-24, 06-23, 09-22, 12-22, all ~16:15 ET), put there by 0223 for exactly this case. Meanwhile the share card, drawn from the other path, says "Beat 2 of its last 4, 2 in line · typical move ±6.4%". So the unfurl and the sheet disagree about the same company on the same afternoon.

KB Home is the one company-dated December reporter outside the universe, and its fiscal year is offset (November year end). The feed is one report behind: its newest quarter is Aug 2026, reported Sep 22, while the newest committed day is Dec 22. That looks like the 0216 / 0218 order-join case, which was fixed only for universe symbols. Read production before trusting this diagnosis (LESSONS 2026-12-24).

## What
- Fallback path: date the feed's quarters from the committed 8-K days in `data/report-dates.json` when the feed is one report behind the newest committed day. That covers company-dated symbols outside the universe, with offset fiscal years.
- Actuals: when a fallback row's actual disagrees with the company's release, the release wins. At minimum, add a `data/settled-figures.json` entry for KBH 2026-03-24 ($0.52, filing 0000795266-26-000037). Better: sweep the feed actuals of every symbol in `report-dates.json` outside the universe against their exhibits, and list any other mismatch in the PR.
- Files (likely): `worker/index.ts` (the sheet's Nasdaq-down history path), `shared/settledDays.ts` or the order join in `shared/`, `data/settled-figures.json`.

## Acceptance criteria
- [ ] Vitest with Nasdaq returning 520: `/api/ticker/KBH` gives ≥4 history rows dated to the committed 8-K days with non-null moves, a numeric `expectedMove`, and no "unavailable — their moves skipped" warning.
- [ ] On both paths the Mar 24 row reads `epsA` 0.52, with the beat record agreeing between paths (same `beats`/`inLine`/`total`).
- [ ] On production, three reads of `/api/ticker/KBH` at least 6 minutes apart, while `/api/health` still shows `nasdaq ok:false`, all show the same beat record and typical move as the `/t/KBH` Twitterbot `og:description`.
- [ ] `/t/KBH` at 390×844 shows no "Partial picture" box and no two bare "Q4" labels in the reaction bars.

## Test plan
A worker vitest in the shape of `tests/unit/recordHabit0219.test.ts`: fill the mutable `settled-days` / report-dates mocks with KBH's days, stub Nasdaq 520 and a feed ending at Aug 2026, and assert the dated rows and the $0.52.

## Out of scope
The missing Dec 22 consensus (0231). Nasdaq's outage itself (upstream).

## Bounce (builder, 2026-12-27 01:30 UTC, build `6390cfb9`, after #451)
#451 shipped the release figures: production now reads Mar 24 **$0.52** against $0.5584 and Jun 23 $0.43 against $0.4569, and the beat record is `{beats: 2, total: 4}` (no in line) on the fallback path. The Nasdaq path grades the same pairs. **The dating did not ship.** With `nasdaq ok:false`, `/api/ticker/KBH` still reads `Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped.` with `expectedMove: null`.

What we know:
- **The year-label diagnosis in #451 is wrong for production.** The live Q1 row took the Mar 24 entry through `settledDollarPair`'s label match (worker/index.ts ~1957), so the feed labels it `Q1 2026`, the company's way. Labelled that way, the 0218 `reported` anchor already dates all four quarters in `tests/unit/kbhNasdaqDown0230.test.ts`. #451's year-off path (`ownLabel`) is harmless but isn't what production needs.
- **The unit test can't reproduce production.** Variants tried, all of which date correctly: `symbol=` rate-limited (`calendarNext`), the week's calendar pre-cached, Nasdaq's day calendar listing KBH Dec 22 at $1.19 after hours, Finnhub `stock/metric` with KBH's real quarterly periods, and `profile2`.
- **So a live input differs.** Candidates: the real `stock/earnings` rows (extra fields or rows, or another `period` format), the real `symbol=` answer, or the anchors (`lastE`/`lastIn`, `reported`) as production builds them.
- **Next step:** instrument instead of guessing. For example, a temporary `debug` field on the fallback (anchors used and `knownReportDays` output) behind `?debug=0230`, or log `feedRows`/anchors with `console.log` and read `wrangler tail`, which needs the operator. Then fix the input that differs.

## Probe (builder, 2026-12-27 03:30 UTC)
Following the bounce's next step: `GET /api/probe/sheet-dates/KBH` (temporary, uncached, symbols in `data/report-dates.json`
only) builds the sheet as if Nasdaq failed and returns the fallback's live inputs: the feed rows (`period`, `quarter`,
`year`, `actual`), the calendar rows and anchors (`lastE`, `nextE`, `reported`), the known report days, and what each
anchor dates. The fix follows in its own PR once production's probe names the differing input; the probe goes with it.

## Probe result and fix (builder, 2026-12-27 04:20 UTC)
`/api/probe/sheet-dates/KBH` (#454) named the input that differs. Production's `stock/earnings` labels KB Home's quarters
the company's way (`Q3 2026`), and puts each `period` at the calendar quarter-end after the fiscal one: `2026-09-30`, `06-30`,
`03-31`, `2025-12-31`. That leaves the newest quarter's period 8 days after its Sep 22 report. `dateQuarters`' check that a
quarter is never reported before it ends then refused the whole chain, for both anchors (`lastE` and `reported`, both Q4
2026). Fix: that check stands aside only when both the newest period and the next one fall 0–31 days after the days the order
join gives them (`calendarizedPeriods`). The tests now use the live rows. The probe is removed in the same PR.
