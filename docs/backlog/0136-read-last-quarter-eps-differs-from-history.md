---
id: 0136
title: A sheet gives two different "last quarter" EPS for the same quarter (Salesforce $5.90 in the Read, $4.95 in its history; Broadcom, Chewy, Ciena too)
status: in-progress
priority: P1
size: S
lens: data-quality
created: 2026-12-02
pr:
by: critic
---

## Why
Critic 2026-12-02 07:00 UTC (build `6dd1bac4`). On 4 of the 26 sheets checked, the Read's estimate bullet and the history table name different actuals for the same reported quarter (Jul 2026), on the same page:

| Ticker | Read ("…versus X last quarter") | History row (same quarter) | Label on the row |
|---|---|---|---|
| **CRM** (reports tonight) | **$5.90** | $2.35 → **$4.95** | "basis differs" |
| AVGO | $3.32 | $2.83 → $3.03 (beat +7.1%) | none |
| CHWY | $0.20 | $0.18 → $0.16 (**miss −11%**) | none |
| CIEN | $2.11 | $1.46 → $1.91 | none |

The other 22 (ADBE, ADSK, AZO, BBY, CASY, COST, DELL, DG, GME, HPQ, HRL, KR, LULU, MDB, MRVL, NTAP, OKTA, SNOW, SNPS, ULTA, VEEV, WDAY) agree to the cent. The cause is 0058's rule: the Read uses last quarter's actual on the upcoming estimate's basis (Finnhub's, the company's own non-GAAP), while the history pairs Nasdaq's actual with Nasdaq's estimate. Each half is defensible, but together a first-time investor reads two "last quarter" numbers one scroll apart and can't tell which is real. For Chewy, the history says it *missed* while the Read implies the estimate is *below* last quarter's result.

Salesforce is the worst case. Its own release ([Q2 FY27, Aug 26](https://investor.salesforce.com/news/news-details/2026/Salesforce-Delivers-Record-Second-Quarter-Fiscal-2027-Results/default.aspx)) gives non-GAAP EPS of **$5.90**, of which **$2.53 a share is a one-off gain on strategic investments**. "Wall Street expects $3.47 a share, versus $5.90 last quarter" reads as a 41% profit collapse. Salesforce reports tonight, and the line is on its sheet and in "What to watch".

## What
On a sheet, one reported quarter has one actual, or both are named. Either:
- the Read says whose figure it is when it differs from the history row ("versus $5.90 last quarter on the company's own basis; Nasdaq's figure is $4.95"), or
- the Read uses the history row's figure when the estimate's basis and the row's basis are the same source, and drops the comparison otherwise.

Where the prior quarter's actual is more than 1.5× the current estimate (or below 0.67×), add a plain clause that the quarters aren't like for like ("last quarter included one-off items"), never a bare comparison. Touch `shared/currency.ts` (`readEstimateBullet`, line ~95) and the `lastUsdEpsA` source at `worker/index.ts:2012`.

## Acceptance criteria
- [ ] Live: for CRM, AVGO, CHWY and CIEN (or their next reporters with the same split), the Read's "last quarter" figure either equals the history row's `epsA` for that quarter or names its source in the same sentence.
- [ ] Live: no sheet among the 30 largest reporters of the next two weeks has an unlabelled Read/history mismatch above $0.015 (script it: compare `read` to `history[0].epsA`).
- [ ] Unit: a ticker whose Finnhub last actual is 5.90, whose Nasdaq row is 4.95, and whose estimate is 3.47 produces a Read bullet that names the basis and doesn't present the drop as like for like.
- [ ] Works at 390×844 and 1440×900 (the bullet wraps cleanly).

## Test plan
Vitest on the Read bullet builder with the CRM fixture above and a matching-basis control (ADBE 6.13 = 6.13).

## Out of scope
Changing which pair the history judges beats on (0058 stands).
