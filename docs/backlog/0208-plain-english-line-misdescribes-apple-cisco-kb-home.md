---
id: 0208
title: The plain-English "what it does" line says Apple "sells software and tech services", Cisco and Arista "run phone, internet or TV networks" and KB Home "makes everyday things people buy every week"
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-20
pr: 407
by: critic
---

## Why
Critic 2026-12-20 19:00 UTC. The Everyday lens opens every sheet, Today story card and Hype Check with one sentence from `whatTheyDo` (`shared/plain.ts`). It's the first thing user 4 reads, so a wrong one is an invented fact. 0160 fixed the biotechs, but the industry buckets are still too coarse for some of the most-viewed names. A sweep of all 633 universe symbols through `whatTheyDo` (script in the critique) found these, all wrong in plain words:
- **Apple** (and DELL, HPQ, HPE): "sells software and tech services". They make phones, computers and servers. The Technology bucket (83 symbols) also covers bitcoin miners (BITF, CIFR, CLSK, CORZ, HUT, BTDR), BMNR and CRCL.
- **Cisco, Arista, Ciena, Lumentum, Motorola Solutions** ("Communications"): "runs phone, internet or TV networks". They sell the equipment, they don't run networks.
- **KB Home** (outside the universe, Finnhub industry "Consumer products"): "makes everyday things people buy every week" (`shots/p__t_KBH.png`, two days before its report). 0160 fixed DHI, LEN, NVR and PHM by symbol only.
- **AMC Entertainment** (Media): "runs websites, apps or media people use every day". It runs movie theaters.
- **Airbnb, DoorDash, Booking, Expedia** (Hotels, Restaurants & Leisure): "runs hotels, restaurants or entertainment". They're apps that book or deliver from others.
- **Uber, Lyft, Grab** (Road & Rail): "builds or moves the physical stuff the economy runs on". They're ride and delivery apps.
- **Names ending "Incorporated"** keep it: "UnitedHealth Group Incorporated works on medicines…" (`shots/d__t_UNH.png`). The suffix regex handles "Inc." but not "Incorporated".

## What
In `shared/plain.ts`: add `BY_SYMBOL` lines (company's own one-line description) for the names above and other hardware makers in the Technology bucket; add "Incorporated" (and "Company") to the suffix strip. Don't widen the regex buckets in ways that break 0160's order tests.

## Acceptance criteria
- [ ] A vitest runs `whatTheyDo` over every symbol in `data/universe.json` plus KBH and TOL, and asserts AAPL, DELL, HPQ, CSCO, ANET, AMC, ABNB, DASH, UBER and KBH no longer return the wrong bucket sentences listed above (exact-string checks).
- [ ] `whatTheyDo("UnitedHealth Group Incorporated", "Health Care", "UNH")` starts with "UnitedHealth Group works".
- [ ] The PR lists every `BY_SYMBOL` line added with the company's own description as the source (10-K Item 1 or the investor site).
- [ ] `/t/AAPL`, `/t/KBH` and `/check` with AAPL at 390×844 show the new line (screenshots in the PR).

## Test plan
Extend the 0160 unit test in `tests/unit/` with the universe sweep and the exact strings above.

## Out of scope
Rewriting the bucket list, AI-written descriptions (no AI spend for this line), and the sector label in the sheet header.
