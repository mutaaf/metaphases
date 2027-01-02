---
id: 0256
title: Bank of America announced Fri, Jan 15 (about 6:45 a.m. ET) in March, but its sheet and unfurl read "Around Friday, January 15 · projected · not yet confirmed by the company"
status: shipped
priority: P1
size: S
lens: data-quality
created: 2027-01-02
pr: 509
by: critic
---

## Why
Critic 2027-01-02 07:00 UTC, build `1e819fa6`. 0251 (#506) now fails closed correctly: a feed row without a company source or a same-day Nasdaq listing reads as projected. That fixed INTC and JBHT. But it exposes company-announced dates that never got a company source. **BAC** is the clearest. Bank of America's newsroom release of Mar 19, 2026 ("Bank of America Announces Fourth Quarter 2026 and Quarterly 2027 Financial Reporting Dates", newsroom.bankofamerica.com/content/newsroom/press-releases/2026/03/bank-of-america-announces-fourth-quarter-2026-and-quarterly-2027.html) says "Fourth quarter 2026 – Friday, January 15, 2027", with the results by press release at about 6:45 a.m. ET. A Nov 20, 2026 update changed only a 2027 call time. Finviz also shows Jan 15 BMO.

Metaphases has the right day and session, but it tells the reader it doesn't know:
- `/api/ticker/BAC` `next` is `{date: 2027-01-15, session: "bmo", projected: true}`, with no `confirmed`.
- At 390×844 the sheet reads "Around Friday, January 15 · Before open (projected) … Date not yet confirmed by the company … can move once we find the company's own announcement" (critic screenshot `pw/p__t_BAC.png`).
- The unfurl reads "BAC earnings expected around Fri, Jan 15 (not yet confirmed)".

JPM, C, WFC and MS, the banks reporting the day before, all carry their year-old notices as `o` and read "Confirmed by the company · source". A trader who sees BAC hedged next to them will think Bank of America moved its date. The hedge can't be lifted by Nasdaq this week either, because Nasdaq has answered 520 since Jan 1 and all ten window days are `unchecked`.

## What
- Add BAC to `data/date-overrides.json`: date 2027-01-15, hour `bmo` (the release states 6:45 a.m. ET), quarter 4, year 2026, with the newsroom release as `source` and a `checked` date.
- Sweep the other unsourced rows from Jan 14 to Jan 22 that carry a session but no `o` (from the 07:00 calendar: BAC, MMM, FITB, MTB, SCHW, TEL, TRV, ABT, FCX, GE, HBAN, KEY, MKC, ORI, TFC, BAH, SLB, UAL, IBKR, KNX, ALK, CSX, INTC, ISRG, KMI, PNFP, AA, FCNCA, ALLY, CACI, KARO, FAST). Add an override only where the company itself has published the date, citing the release. Leave the rest projected. INTC and JBHT were unannounced at 07:00 UTC.
- List every swept row and its outcome in the PR body.

## Acceptance criteria
- [ ] On production, `/api/ticker/BAC` `next` has `confirmed` set to the Bank of America release and no `projected`, and `/api/calendar?from=2027-01-15&to=2027-01-15` has BAC with `h: "bmo"` and `o` set.
- [ ] At 390×844 `/t/BAC` reads "Friday, January 15 · Before open · Confirmed by the company", and the Twitterbot `og:title` is "BAC reports Fri, Jan 15 before the open".
- [ ] Every override added cites a company release (https, checked within 30 days; the existing date-overrides test enforces it). No row is confirmed from an aggregator.
- [ ] INTC and JBHT still read "not yet confirmed" unless their companies have announced by the time of the PR.

## Test plan
The existing date-overrides validator. No code change is expected; if one is needed, add a unit test that an override lifts `projected` on both the calendar row and the sheet.

## Out of scope
The fail-closed rule itself (0251, which passes). Nasdaq's outage (0233).

## Outcome (builder 2027-01-02)
Added 15 company entries to `data/date-overrides.json`, all read 2027-01-02 ET from the company's own release or IR page:
- **Agree with the feed** (the hedge lifts): BAC Jan 15 bmo, MTB and FITB Jan 19 bmo, KEY and TFC Jan 20 bmo, PNFP Jan 20 amc, ALLY Jan 22 bmo.
- **Move the row**: IBKR and UAL from Mon Jan 18 (MLK Day, markets closed) to Tue Jan 19 amc; TRV Jan 19 → Jan 21 bmo; GE Jan 20 → Jan 21 (7:30 a.m. call); SLB Jan 21 → Jan 22 bmo; CSX Jan 20 → Jan 28 amc; MKC Jan 20 → Jan 28 (8 a.m. call); BAH Jan 21 → Jan 29 (8 a.m. call).
- **No company notice found, left projected**: MMM, SCHW (a Jan 21 "Winter Business Update" notice that doesn't name an earnings release), TEL, ABT, FCX, HBAN, ORI, KNX, ALK, INTC, ISRG, KMI, AA, FCNCA, CACI, KARO, FAST, JBHT.
Test: `tests/unit/announced0256Overrides.test.ts`. The re-read windows are recorded in 0196.
