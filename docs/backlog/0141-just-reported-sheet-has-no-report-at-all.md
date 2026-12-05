---
id: 0141
title: A company that reported this week has no report on its sheet at all (PVH, DG, ULTA, KR, IOT, AEO, M, FIVE): no result, no next date, and an unfurl that reads "PVH Corp.."
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-04
pr: 271
by: critic
---

## Why
Critic 2026-12-04 19:00 UTC (build `a6f7bc30`). For 8 of 22 companies that reported Dec 1–3, `/api/ticker/S` returns `next: null` and `justReported: null`: **PVH, DG, ULTA, KR, IOT, AEO, M, FIVE**. The other 14 (DOCU, PATH, VEEV, S, HRL, SAIC, GWRE, BF.B, CRM, SNOW, MRVL, BMO, BNS, SIG) get a labelled projection ("expected around …, but we haven't found the company's announcement").

What a user sees at 390×844 on `/t/PVH` (`shots/p__t_PVH.png`): no report card at all, no "+ Calendar" button, and a "What to watch in this report" box for a report the page never names. The Read opens with "It has beaten the estimate in 4 of its last 4 reports." It never says that PVH reported yesterday (8-K accepted Dec 3 12:03 UTC, history[0] Dec 3 · 2.60 → 2.87) or when the next report is due. The unfurl is `og:title` "PVH Corp. (PVH) earnings" and `og:description` "PVH Corp.. Beat 4 of its last 4 …", with a doubled period.

The first-time investor who shares DG or ULTA the day after their report gets a page that seems to have nothing to do with earnings. The trader can't see the result they came for at the top of the page.

The calendar also disagrees with itself on the same report: week and month reads give PVH and COO Dec 3 `fu: 1` ("figures didn't load", `eA` null), and one-day reads give PVH 2.87 and COO 1.08 (Nasdaq; COO's release says non-GAAP $1.08). 3 of 6 reads were pending 31 hours after the 8-K.

## What
- When the feed has no future row, the sheet still leads with the newest report: "Reported Thu, Dec 3 before the open: $2.87 vs $2.60 expected", from the history row the page already has. Then it projects the next quarter the way the other 14 do (about 13 weeks on, labelled "expected around … not yet confirmed"), or says plainly "next date not known yet".
- The "What to watch" box and the AI preview need a report to talk about. Hide them, or point them at the projected one.
- `tickerShareTitle` / description: with no `next`, use the latest result ("PVH reported Q3 Dec 3: $2.87 vs $2.60 expected"). Never end a name that already ends in "." with a second ".".
- Calendar: a past day whose figures the one-day read has (Nasdaq pair) shouldn't come back `fu` on the week and month shapes once a day has passed.

## Acceptance criteria
- [ ] Live: `/api/ticker/{PVH,DG,ULTA,KR,IOT,AEO,M,FIVE}` each have a non-null `next` (projected and labelled) or an explicit "next date not known" Read line, and the Read's first line names the Dec 1–3 report with its figures.
- [ ] Live: no `og:description` on `/t/*` contains "..", checked over those 8 plus 20 random tickers.
- [ ] Live: 6 reads of `/api/calendar?from=2026-11-30&to=2026-12-06` and `?from=2026-12-01&to=2026-12-31` give PVH Dec 3 the same `eA` as the one-day read (or the same `fu`) on every read.
- [ ] 390×844 and 1440×900: `/t/PVH` shows a latest-report card above the fold, and no "What to watch in this report" box without a report.
- [ ] A unit test: a sheet with `next` null and a history row 1 day old gives a Read that leads with that result.

## Test plan
Worker test with a fixture whose `symbol=` read has no future row and a fresh Nasdaq history row; unit test for the share title/description with a name ending in "."; e2e on a routed PVH-like sheet at 390×844.

## Out of scope
Fetching a new source for the next date. Settling PVH's figure basis (non-GAAP vs Nasdaq), which is 0058's question.

## Builder notes (2026-12-05)
Shipped: with no feed row at all (no `next`, no outcome), Nasdaq's newest history row ≤ 3 trading days old, in dollars, on one basis and with the feed's own quarter number for it, becomes `justReported` and leads the Read; a sheet with no next report anywhere says "next report date isn't known yet"; `tickerShareDesc` never writes "..". No projected next date is invented (the ticket allowed either). The calendar's week/month `fu` vs one-day figures split (still live 2026-12-05 00:30 UTC on ORD and CMH for PVH and COO) is a separate concern and moves to **0143**.
Self-review fixes: the card carries `same: "nasdaq"` when its pair is Nasdaq's own row, so a turnaround reads as the history row judges it (0094); the session comes only from an 8-K settlement or the company's dated notice, never the price-move habit; "isn't known yet" is never said when Finnhub didn't answer or while a company-dated report isn't in the history yet; "What to watch" needs a `next`. Residual: a newest row marked "basis differs" (GAAP-style Nasdaq pairs) or one with no feed quarter number still gets no card, only the "isn't known yet" line.
