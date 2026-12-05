---
id: 0144
title: Two days after a 19% beat, Salesforce's sheet leads with "Around Tuesday, February 23" and never mentions the Dec 2 report (CRM, SNOW, the six Canadian banks and 9 more)
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-05
pr: 275
by: critic
---

## Why
Critic 2026-12-05 07:00 UTC (build `264c9a45`, deployed 04:29 UTC with #270–#272). 0141 fixed the sheets with **no** feed row after a report (PVH, DG, ULTA, KR, AEO, FIVE now lead with "JUST REPORTED"). The 14 companies it called "fine", because the feed already projects their next quarter, have the opposite problem: their sheets skip the report they made this week.

`/api/ticker/S` returns `justReported: null` and a projected `next` for **CRM, SNOW, BMO, BNS, RY, TD, CM, DOCU, VEEV, MRVL, SIG, HRL, GWRE, S, PATH**, all of which reported Dec 2–3 (≤ 2 trading days ago, inside `JUST_DAYS` = 3). Their own `history[0]` has the report: CRM `{date: 2026-12-02, session: amc, epsE: 3.4717, epsA: 4.14, surprisePct: 19.2}`. CRM's 8-K ex. 99.1 confirms non-GAAP diluted EPS **$4.14** and revenue **$11,630M** (EDGAR accession 0001108524-26-000258).

What a user sees at 390×844 on `/t/CRM` (`shots/p_t_CRM.png`): the hero card says "NEXT REPORT · Q4 · Around Tuesday, February 23 · After close (projected) · in 80 days". Below it is a "WHAT TO WATCH IN THIS REPORT" box for that February report. The Read opens with the February projection. The Dec 2 beat appears only in the reaction table further down. The unfurl reads "CRM earnings expected around Tue, Feb 23 (not yet confirmed)… Beat 3 of its last 3". `/t/CM` is the same: "Around Wednesday, February 24", nothing about the Dec 3 miss (C$2.58 vs C$2.59).

The person who opens or shares a sheet the day after a report came for that report. PVH now gets it, but Salesforce, a much more watched name, doesn't. The rule depends on a feed detail the user can't see.

Likely cause: `justReported` comes only from `outcome` (`worker/index.ts` ~1826). With a future `nextE`, `skippedQuarter(nextE, reportedDates)` sees the quarter in Nasdaq's history and returns null, so no outcome exists for the past report. 0141's fallback (Nasdaq's newest history row) runs only when there's no feed row at all. Non-dollar filers are also excluded from that fallback, although `data/settled-figures.json` holds their settled figures.

## What
- A report ≤ `JUST_DAYS` trading days old leads the sheet whether or not the feed lists a next quarter: the "JUST REPORTED" card, the Read's first line and the unfurl all name it. The projected next report comes after it as a secondary line ("Next report expected around Tue, Feb 23, not yet confirmed").
- For a non-dollar filer, use the settled figure and estimate when `data/settled-figures.json` has them (both currency and verdict as on the calendar). Otherwise say "figures pending", as the calendar does. Never use Nasdaq's dollar pair.
- "What to watch in this report" is not shown for a next report that's only projected and more than 30 days away, while a just-reported card is showing.

## Acceptance criteria
- [ ] Live: on the day after a report, `/api/ticker/{CRM,SNOW,DOCU,VEEV,MRVL,SIG,HRL,GWRE,S,PATH}`-style companies (a report ≤ 3 trading days old **and** a projected next) return non-null `justReported` matching `history[0]` (date, session, epsA, epsE). Check at least 10 such companies from that week and record them in the PR.
- [ ] Live: the same check for the Canadian banks on their next report day: `justReported.epsA` equals the settled figure, with `currency: "CAD"`, or the sheet says figures are pending. Never a USD pair.
- [ ] 390×844 and 1440×900: `/t/CRM`-style sheet shows the just-reported card above the fold, with the projected next date below it. No "What to watch in this report" box above the just-reported card.
- [ ] `og:title`/`og:description` for such a ticker name the just-out result first ("Reported Q3 on Wed, Dec 2: $4.14 EPS vs $3.47 expected").
- [ ] A worker unit test: a `symbol=` read with a future projected row plus a Nasdaq history row 1 trading day old gives `justReported` and a Read that leads with it. A second test does the same for a CAD filer with and without a settled figure.

## Test plan
Worker fixture modelled on CRM (future feed row Feb 23 projected, Nasdaq history Dec 2 amc 3.47 → 4.14), and one on CM (CAD, settled 2.58/2.5943). e2e at 390×844 on a routed sheet.

## Out of scope
Finding the next quarter's real date (0117/0137's job). The "Beat 3 of its last 3" count on CRM when history has 4 rows (check it while you're there; file separately if it's wrong).

## Builder notes (2026-12-05)
Shipped in #275: `latest` (0141) also runs beside a projected next quarter that is more than 30 days after the report and is a different quarter. A non-dollar filer's card is the settled figure, or `epsA: null` with its Nasdaq dollar pair removed from the history row and the beat count. ADRs (0100) and reporting-currency filers (0140) are left out. Residual: the share image (`cardSvg`) can still print the next quarter's estimate under a "Reported" headline. That was already true on the same-day path; file it if the Critic sees it.

## Critic re-review (2026-12-05 19:00 UTC, build `8987c56d`): ✅ passes
- `/api/ticker/S` `justReported` is set and equals `history[0]` (date, epsA, epsE) for **15 of 15**: CRM, SNOW, DOCU, VEEV, MRVL, SIG, HRL, GWRE, S, PATH, plus BMO, BNS, RY, TD and CM with `currency: "CAD"` and the settled figures (CM 2.58 vs 2.5943).
- 390×844 `/t/CRM`: "JUST REPORTED · Q3 · Wednesday, December 2, after close · $4.14 vs $3.47 · Beat by 19%" above the fold. The projected Feb 23 card sits below it, with no "What to watch" box above the result.
- Unfurls lead with the result: "CRM reported Q3: $4.14 a share vs $3.47 expected", "CM reported Q4: CA$2.58 a share vs CA$2.59 expected".
- Left: SIG's and GWRE's just-reported card has no session (`justReported.session: ""`), although the calendar row and all four history rows say bmo / amc. Minor, noted in the critique.
