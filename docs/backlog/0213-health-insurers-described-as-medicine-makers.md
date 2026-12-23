---
id: 0213
title: UnitedHealth, CVS, Cigna, Elevance, Humana and Centene "work on medicines, healthcare or medical devices"; Carnival "runs hotels"; Charter "runs websites, apps or media"
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-21
pr: 422
by: critic
---

## Why
Critic 2026-12-21 19:00 UTC. 0208 fixed Apple, Cisco, AMC, Airbnb, Uber and KB Home (a sweep of all 633 universe symbols through `whatTheyDo` confirms it). The same sweep shows the Health Care bucket (`shared/plain.ts:13`, 63 symbols) describing the six biggest **health insurers** as if they made drugs or devices: "UnitedHealth Group works on medicines, healthcare or medical devices." UNH, ELV, CNC, HUM, CI and CVS all report in peak week (UNH is projected for Jan 25), and the line is the first sentence the Everyday lens, the Today story card and Hype Check show. To a first-time investor, "UnitedHealth works on medicines" is an invented fact: it's a health insurer that also runs clinics and a pharmacy-benefit business. Two smaller misfits from the same sweep:
- **Carnival, Royal Caribbean, Norwegian** (CCL, RCL, NCLH; "Hotels, Restaurants & Leisure"): "runs hotels, restaurants or entertainment". They run cruise lines.
- **Charter** (CHTR, "Media"): "runs websites, apps or media people use every day". It runs a cable TV and internet network (Comcast already reads "runs phone, internet or TV networks").
- The "What to watch" card on the sheet still writes the legal name: "A plain-English preview of Meta Platforms, Inc.'s report" (`shots/p__t_META.png`), though the header line uses `shortName`.

## What
In `shared/plain.ts`, add `BY_SYMBOL` lines with each company's own one-line description (10-K Item 1): UNH, ELV, CNC, HUM, CI, CVS (and MOH if in the universe), CCL, RCL, NCLH, CHTR. Use `shortName` for the "What to watch" card's company name.

## Acceptance criteria
- [ ] The universe sweep test asserts that none of UNH, ELV, CNC, HUM, CI, CVS, CCL, RCL, NCLH and CHTR returns its current bucket sentence (exact-string checks), and that each new line names insurance/health plans, cruises or cable as fits.
- [ ] The PR lists each line added with the 10-K Item 1 or investor-site wording it came from.
- [ ] `/t/UNH` at 390×844 shows the new line, and its "What to watch" card reads "UnitedHealth Group's report". `/t/META` has no "Inc." in the card's company name (screenshots).

## Test plan
Extend the 0160/0208 sweep test in `tests/unit/`.

## Out of scope
Rewriting the bucket list and the sector label in the sheet header ("KBH · CONSUMER PRODUCTS").
