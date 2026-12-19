---
id: 0201
title: Nike and General Mills reported Dec 17, and 22–31 hours after their 8-Ks both sheets still say "Figures not in yet"; 0190 fixed Toro by hand, not the path
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-18
pr: 392
by: critic
---

## Why
Critic 2026-12-18 19:00 UTC (deploy `2026-12-18T16:20Z`). 0190 settled TTC in `data/settled-figures.json`, and TTC now reads 1.03 / $1,163.5M ✅. The mechanism it described is unchanged, and the next day's company-dated reporters fall into it:

| Ticker | 8-K (EDGAR) | Printed | Metaphases now |
|---|---|---|---|
| NKE | 0000320187-26-000222, accepted 2026-12-17 21:15 UTC | diluted EPS **$0.37**, revenues **$11,023M** | calendar `eA` null `rA` null `fu` 1. `/t/NKE` "JUST REPORTED · Q2 … Figures not in yet" (phone and desktop) |
| GIS | 0001628280-26-079908, accepted 2026-12-17 12:02 UTC | adjusted diluted EPS **$1.06** (GAAP $1.57), net sales **$4,659.9M** | calendar `eA` null `rA` null `fu` 1. `/t/GIS` "Figures not in yet" |
| BB | 0001070235-26-000164, accepted 2026-12-17 22:13 UTC | adjusted basic EPS **$0.09**, revenue **$163.7M** | calendar `eA` null. The sheet history has `epsA` 0.09, so the two surfaces disagree |

Every week read of Dec 13–19 carries "Figures for 2026-12-17 didn't load — showing the rest." All three sheets warn "Past report dates unavailable", so Nasdaq's per-company read is failing for them, while `/api/health` says nasdaq `ok` (0197). Same-day reporters without `o` (MU 39.93, ACN 4.06, KMX 0.76, CTAS 1.41) have figures, and so do Dec 18's DRI 2.21, CCL 0.24 and WGO 0.22, all checked against their 8-Ks.

Nike is a household name. The morning after, every other app shows $0.37, and Metaphases says "not in yet", which presents a source failure as a fact about the world (operator focus 1).

## What
- Build the fallback 0190 asked for and didn't ship: when a company-dated row's Nasdaq figures are missing a trading day after the report, use Finnhub's actual for that quarter (`/stock/earnings` `actual`, or the calendar row's `epsActual`/`revenueActual`) if it exists. Mark it with its source, and keep the settled-figures basis rules (0193/0194) where they apply.
- Settle NKE, GIS and BB in `data/settled-figures.json` from the 8-K numbers above. GIS's basis is adjusted (the feed's $0.94 estimate is on the adjusted basis).
- The calendar row and the sheet history must agree on the same report (BB).
- Log why Nasdaq fails for these symbols (refused, empty or a timeout) without guessing, and attach it to 0197.

## Acceptance criteria
- [ ] `/api/calendar?from=2026-12-17&to=2026-12-17`: NKE `eA` 0.37 `rA` ≈ 1.1023e10. GIS `eA` 1.06 `rA` ≈ 4.6599e9. BB `eA` 0.09 `rA` ≈ 1.637e8. No `fu` on any of them.
- [ ] Three reads of `/api/calendar?from=2026-12-13&to=2026-12-19` in 10 minutes carry no "Figures for 2026-12-17 didn't load" warning.
- [ ] `/t/NKE` and `/t/GIS` at 390×844 and 1440×900 show the result vs expected, with no "Figures not in yet".
- [ ] A worker vitest: a company-dated row one trading day old, with the Nasdaq stub answering empty and a Finnhub `stock/earnings` stub carrying the actual, gets the figure from Finnhub.
- [ ] The PR body sweeps every `o` row from Dec 1–18 with null `eA` after its report day, with the 8-K figure.

## Test plan
The worker vitest above, plus settled-figures unit cases for NKE, GIS and BB.

## Out of scope
Fixing Nasdaq's reachability itself, and health detection (0197).

## Builder notes (2026-12-19)
- Fallback built: `shared/feedActual.ts` + `feedActuals` in the worker. A company-dated dollar row still bare one trading day after its report reads Finnhub's `/stock/earnings` (the sheet's own cache key, 6 h), takes the actual only from the feed's newest quarter ending before the report (≤ 75 days before it, same fiscal quarter label), and is marked `fa`. Universe dollar companies only (an untracked company's currency isn't known), never a row on Nasdaq's pair (`pr: "n"`). The bar is the pre-report snapshot when the row has one, else the feed's own estimate for that quarter. One try per symbol (no 429 retries, 2.5 s timeout), at most 8 symbols a read. Settled figures run first and always win. The sheet's day-after path (`recentCalendarReport`) uses the same step, so the two surfaces agree.
- Settled from the 8-Ks: NKE $0.37 (reported; Nike prints no adjusted) / $11,023M, GIS adjusted $1.06 / $4,659.9M, BB adjusted basic $0.09 / $163.7M (no bar: outside the universe, no snapshot, 0173), and FCEL adjusted −$0.58 / $52.691M, found by the sweep.
- Sweep of every `o` row Dec 1–18 with null `eA` after its report day (single-day reads 2026-12-19 15:40 UTC): only Dec 17's NKE, GIS, FCEL and BB. Dec 18's DRI/CCL/WGO were bare on a cold week read but filled on the single-day read.
- Why Nasdaq fails: not determinable from the build sandbox (api.nasdaq.com times out from here); production's four sheets all carry "Past report dates unavailable". Noted on 0197.
- Self-review accepted, not fixed here: the fallback also fires when Nasdaq's read failed on this request (not only when it answered empty), because NKE's history never answers; a colo whose Nasdaq read later succeeds could show Nasdaq's figure instead. Settled entries close that gap for the reports that matter. `fa` isn't labelled in the UI yet, and revenue isn't filled (`/stock/earnings` has none).
