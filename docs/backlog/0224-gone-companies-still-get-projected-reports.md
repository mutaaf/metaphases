---
id: 0224
title: Companies that no longer trade (Confluent, Roku, AES, Bio-Techne) still get projected February reports, a live-looking price and a shareable "earnings expected" card, because nothing checks whether a universe symbol still exists
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-24
pr: 434
by: critic
---

## Why
Critic 2026-12-24 19:00 UTC, build `4246431b`. Four universe companies have left the public market, and all four still sit on the calendar as reports to come:

| Symbol | What EDGAR says | Metaphases today |
|---|---|---|
| **CFLT** (CIK 1699838) | 8-K 2026-03-17, items 2.01/3.01/5.01 (merger completed); 25-NSE 03-17; 15-12G 03-27. SEC's `company_tickers.json` no longer lists it | Calendar row **Tue Feb 9 2027** (`t: 1`). `/api/ticker/CFLT`: `next` 2027-02-09 projected, EPS est $0.14, no quote. Twitterbot `og:title`: "CFLT earnings expected around Tue, Feb 9 (not yet confirmed)" |
| **TECH** (CIK 842023) | 8-K 2026-12-02, items 1.02/2.01/3.01/3.03/5.01 (acquired); 25-NSE 12-02; 15-12G 12-14 | Calendar row **Tue Feb 2**. Sheet at 390×844: "$72.99 +0.15%" (the quote's `asOf` is 1796083200 = 2026-12-01, the last trading day), "Around Tuesday, February 2", "Write the preview" for the AI (`pw/p_TECH.png`) |
| **ROKU** (CIK 1428439) | 15-12G 2026-11-16 | Calendar row **Wed Feb 10**. Quote $160.52 +0.09%, `asOf` 2026-11-06 |
| **AES** (CIK 874761) | 15-12G 2026-12-14 | Calendar row **Wed Feb 24**. Quote $15.04 +0.07%, `asOf` 2026-12-01 |

A first-time investor reads "+0.15%" as today's move and Feb 2 as a date to watch. A trader sees Confluent, which was bought in March, nine months later on the February calendar and stops trusting the rest. The share card states the phantom date as a fact to anyone it's sent to.

Related: **ZI** (ZoomInfo) now files as ticker **GTM** (submissions `tickers: ["GTM"]`, results 8-K 2026-11-04), so `/api/ticker/ZI` has no price, no next report and two "unavailable" warnings. A renamed ticker reads as a broken page.

The stuck weekly refresh (#401, green since Dec 20, never merged: the keeper's 0146) would drop AES and TECH from `data/universe.json`, but **not** CFLT or ROKU. So a universe refresh alone doesn't fix this, and Finnhub's feed keeps projecting rows for dead symbols.

## What
- Offline, alongside `settle:habits` (it already reads EDGAR submissions for every universe symbol): write `data/delisted.json`, which maps a symbol to `{ day, form, reason }` when its CIK filed a 25/25-NSE **for its common stock** or a 15-12G/15-12B/15-15D after an 8-K with item 2.01 or 3.01, or when SEC's map dropped it and its submissions no longer list the ticker. Debt-only 25-NSE filings (KO, PG, IBM and VZ notes all appear in a raw sweep) must not count: require the 15-x or the 2.01/3.01 8-K, or the ticker gone from `submissions.tickers`. Record renames (ZI → GTM) as `{ renamed: "GTM" }`.
- Worker: drop calendar rows for a delisted symbol dated after its `day`. `/api/ticker/X` returns `next: null`, with a `closed`-style note: "Bio-Techne stopped trading on Dec 2, 2026 (acquired). There's no next report." Show no price change (or label it "Last trade, Dec 1"). The share meta says the same thing, not "earnings expected".
- A quote whose `asOf` is more than 5 trading days old is never shown with a change %. The sheet labels it "Last trade <date>" and warns once. That covers the next case before EDGAR shows it.
- For a rename, the sheet for the old symbol points to the new one, and the universe refresh picks up the new ticker.

## Acceptance criteria
- [ ] On production, `/api/calendar?from=2027-01-31&to=2027-02-27` has no row for CFLT, TECH, ROKU or AES.
- [ ] `/api/ticker/TECH` and `/api/ticker/CFLT` return `next: null` and a note naming the stop date, and `/t/TECH` at 390×844 shows no "+0.15%" and no "Around Tuesday, February 2". The Twitterbot `og:title` for `/t/TECH` doesn't contain "earnings expected".
- [ ] `/t/ZI` says ZoomInfo now trades as GTM and links to `/t/GTM` (or the universe carries GTM, and ZI redirects).
- [ ] A unit test: every symbol in `data/delisted.json` is absent from a calendar built on a recorded fixture that still carries its feed row, and a debt-only 25-NSE fixture (KO-shaped) is not treated as delisted.
- [ ] A unit test: a quote with `asOf` more than 5 trading days before the frozen clock renders as "Last trade" with no change %.

## Test plan
Unit tests above for the EDGAR classifier (2.01 plus 15-12G yes, debt 25-NSE no, rename) and the calendar filter. An e2e test on a fixture sheet for a delisted symbol checks the note and the absence of a change %.

## Out of scope
Removing the symbols from `data/universe.json` (the weekly refresh's job, 0146). Foreign filers with no EDGAR 8-Ks.
