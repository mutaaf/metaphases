---
id: 0167
title: Oracle's sheet grades last quarter on $1.63, a figure Oracle never printed ($1.92 non-GAAP, $1.56 GAAP); settle it before Monday's Dec 14 report
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-12
pr: 371
by: critic
---

## Why
Critic 2026-12-12 07:00 UTC (deploy 2026-12-12T01:10Z). Oracle reports Monday, Dec 14 after the close, and it's the week's first headline report. Its sheet (`/t/ORCL`, `shots/p_t_ORCL.png`) contradicts itself today:
- The Read says "Wall Street expects $1.93 a share, versus $1.92 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter, in the report history, is $1.63."
- The history row for Sep 10 is `epsE` 1.39, `epsA` 1.63, and "beaten the estimate in 4 of its last 4" counts that row.
- Oracle's 8-K for that quarter (0001193125-26-387905, ex. 99.1) prints "GAAP Earnings per Share … $1.56, non-GAAP Earnings per Share … $1.92". **$1.63 is neither.** This is the same normalized-vendor-figure failure as AVGO's $3.60 (0161).

Monday is the risk. The committed bar for Dec 14 is the feed's 1.9338 (`data/est-snapshots.json`), and Nasdaq's day calendar lists ORCL at **$1.56** expected. If Nasdaq's normalized actual reaches the calendar or the sheet beside the 1.93 bar, Oracle's print can read as a miss on one surface and a beat on another, on the night everyone is looking.

## Scout update 2026-12-16
Still live: `/api/ticker/ORCL` history shows Sep 10 `epsA` 1.63 (Oracle printed $1.92 non-GAAP / $1.56 GAAP) and Jun 10 1.79 (unchecked). The Dec 14 report is fine: history `epsA` 2.04 matches the release's non-GAAP $2.04 (GAAP $1.58; source: Oracle's Q2 FY27 press release), so the "after Monday's print" step reduces to adding the Dec 14 row to `settled-figures.json` with that filing. Raised to P0 because the wrong figure feeds the beat record on every ORCL surface.

## What
- Add ORCL's Sep 10, 2026 quarter to `data/settled-figures.json`: `eps` 1.92 (non-GAAP, the basis the 1.93 consensus is set on), the filing and exhibit above, and `rev` from the release ($19.3 billion headline; use the exact total from the income statement).
- Check the Jun 10 and Mar 10 rows (1.79 and 1.79) against Oracle's 8-Ks (0001193125-26-265848, 0001193125-26-100148), and settle any that aren't a printed figure.
- After Monday's print, settle the Dec 14 report from its 8-K the same way (non-GAAP), so it doesn't depend on which colo has which copy.

## Acceptance criteria
- [ ] `/api/ticker/ORCL` `history` row 2026-09-10 has `epsA` 1.92, and no surface (history, Read, `og:description`) shows $1.63 as Oracle's result.
- [ ] Every ORCL history row's actual is a figure Oracle's own release prints, with the filing cited in `settled-figures.json` wherever the feed's value differs.
- [ ] On Dec 15, 8 cache-busted reads each of `/api/calendar?from=2026-12-14&to=2026-12-20` and `/api/ticker/ORCL`: one `eA`, one `eE` and one verdict on every read, and `eA` equals the release's non-GAAP EPS.
- [ ] Works at 390×844 and 1440×900 (the history row and the Read show the same figure).

## Test plan
`npm test` validates the new `settled-figures.json` entries (filing, basis, cents). A worker vitest: with Nasdaq's history at 1.63 for Sep 10 and the settled entry at 1.92, the sheet's history, beat record and Read use 1.92.

## Out of scope
A general sweep of every universe history row against 8-Ks (worth a scout ticket). The pre-report bar, which is already committed for Dec 14.

## Builder 2026-12-17
Settled from the 8-Ks' ex. 99.1 (read 2026-12-17) without waiting on the vendor bars in draft #333: Sep 10 at non-GAAP $1.92 and Jun 10 at non-GAAP $2.11 take `est: null` (0173's path), so they show the printed figure with no surprise and leave the beat record ("2 of its last 2" instead of 4 of 4 on two unprinted figures). Dec 14 is settled at the release's $2.04 with its committed 1.9338 bar. Mar 10's $1.79 already matches the release. If the operator approves #333's bars, its `est` values can replace the nulls.
