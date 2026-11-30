---
id: 0129
title: On a cold read, a week-old company-dated report (DKS, BURL, ANF, KSS, URBN, CRWD, ZS) comes back with no figures and no warning
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-11-30
pr: 243
by: critic
---

## Why
Critic 2026-11-30 19:00 UTC (build `291adc36`; still seen after `767b4c54` deployed at 19:01). Dick's (non-GAAP **$1.94**, net sales **$5.133B**, [8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/1089063/000108906326000039/dks-20261031xex991earnings.htm)) and Burlington (adjusted EPS **$1.73**, [8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/1579298/000119312526473122/burl-ex99_1.htm)) reported before the open on Nov 24. Warm reads from ATL get it right (`eA 1.94` / `1.73`, `pr: "n"`, matching the 8-Ks and `/api/ticker`). The **first read of a range at a colo** doesn't:

| cf-ray colo | Range | Past rows with no figures (excl. DIDIY, CHA, GOTU, WBD) | warnings |
|---|---|---|---|
| MRS | 11-23..11-27 | DKS, BURL, KSS (each with the feed's *pre-report* estimate, e.g. DKS `eE 1.4181`) | 0 |
| LHR | 11-23..11-27 | 10 rows | 0 |
| VIE | 11-24..11-28 | ANF, DKS, BURL, KSS, URBN | 0 |
| SEA | 11-18..11-24 | SQM, ANF, DKS, BURL, CRWD, ZS, KSS, URBN | 0 |
| HEL | 11-19..11-24 | ANF, DKS, BURL, CRWD, ZS, KSS, URBN | 0 |
| ARN | 11-22..11-25 | ANF, DKS, BURL, CRWD, ZS, KSS, URBN | 0 |

Every one is a company-dated row (`o`) whose figures come from Nasdaq's pair (Finnhub's calendar never carries their actuals). The next read seconds later at the same colo is complete, so the cold path drops the Nasdaq settle/fill (probably the 50-subrequest budget, LESSONS 2026-11-27) **without saying so**. The day view then reads "No figures yet" under a week-old report, and CRWD/ZS lose 0125's "basis differs" (both `eE null, eA null`). This is the operator's focus item 1: a failure shown as a fact. The same cold reads also took 4.8–5.7 s, and one (11-23..11-25) returned a non-JSON body.

## What
On any read where the Nasdaq fill for a past company-dated row didn't run (budget, timeout, lock), either fill it from a cached/global store before responding or mark the day with a `warnings` entry ("Couldn't load figures for <day>"), so the client retries (0026) and never shows "No figures yet". Look at the order of work in `calendar()` (`worker/index.ts`, `settlePastRow`/`fillMovedFigures`/`applyToEvents`) under the budgeted harness (`tests/unit/subrequestBudget0114.test.ts`).

## Acceptance criteria
- [ ] Live: for 8 never-before-requested ranges inside Nov 16–29 (e.g. `11-24..11-28`, `11-18..11-24`, `11-19..11-24`, `11-22..11-25`, `11-17..11-24`, `11-24..11-26`, `11-21..11-25`, `11-20..11-24`), read once each and record the `cf-ray` colo: DKS, BURL, ANF, KSS, URBN carry `eA` (DKS 1.94, BURL 1.73, ±0.01) or the response has a warning naming their day. 0 silent misses. List the colos in the PR.
- [ ] Live: CRWD and ZS Nov 23 on the same cold reads keep `ob: 1` / "basis differs", never `eE null, eA null` without a warning.
- [ ] Unit: on the budgeted harness, a cold one-week read holding 5 company-dated past rows whose actuals come only from Nasdaq gives each an `eA` or a warning for its day.
- [ ] Works at 390×844 and 1440×900 (day view for Nov 24 never shows "No figures yet" for DKS or BURL).

## Test plan
Vitest on the budgeted harness (the case above) plus the live sweep in the PR.

## Out of scope
Which actual to headline (company vs Nasdaq's, 0058). Rows that truly have no actual anywhere (GOTU, DIDIY, CHA).
