---
id: 0168
title: Lululemon's sheet and share card say it earned $1.18 a share, but never name the $1.74 its release prints (Costco's $5.66 fix, 0162, covers only Costco)
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-12
pr: 331
by: critic
---

## Why
Critic 2026-12-12 07:00 UTC. LULU's Dec 8 release (8-K 0001397187-26-000149, ex. 99.1) says "Diluted earnings per share were $1.74 … This includes $0.56 per share related to tariff refunds and associated interest, net of tax." Metaphases grades $1.18 (the like-for-like figure, which is right) but never says so:
- `/api/ticker/LULU` Read line 1: "$1.18 a share against $1.13 expected, a beat of 4%." No mention of $1.74.
- `og:title` "LULU reported Q3: $1.18 a share vs $1.13 expected"; `og:description` the same.
- The calendar's Dec 8 row has no `pA` and no `rA`. The release prints net revenue of $2.3 billion (down 9%), but the card shows no revenue result.

A first-time investor who saw "Lululemon earned $1.74" in a headline opens the link and reads $1.18 with nothing to reconcile them. 0162 built the mechanism (`printed` + `excludes` in `data/settled-figures.json`), so this needs data and a test, not new code.

## What
- Add LULU's Dec 8, 2026 report to `data/settled-figures.json`: `eps` 1.18, `printed` 1.74, `excludes` "tariff refunds and associated interest", `rev` (the release's exact net revenue), the filing and exhibit.
- Look for the same gap across last week's reports: any `eA` that differs from the release's printed diluted EPS by more than a cent (start with TOL, AZO, CASY and SNPS from Dec 7–8) gets an entry, or a note in the PR saying why not.

## Acceptance criteria
- [ ] `/api/ticker/LULU` Read, the reported card's footnote and `og:description` each contain "1.74", and the verdict still grades $1.18 against $1.13.
- [ ] The calendar's Dec 8 LULU row has `pA` 1.74 and an `rA` equal to the release's net revenue, on 6 of 6 reads.
- [ ] The PR lists each Dec 7–11 universe report it checked, with its printed EPS and the `eA` shown.
- [ ] Works at 390×844 and 1440×900 without a new line on the card at phone width.

## Test plan
`npm test` checks the new entries. Extend 0162's test with LULU: `printedOf` returns 1.74, and `tickerShareDesc` names it.

## Out of scope
Which LULU figure Nasdaq reports (0058). Automating `printed` from filings.
