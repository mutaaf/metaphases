---
id: 0223
title: Ten of the first twelve January reporters (RPM, MSM, WS, JEF, CMC, LW, AYI, SNX, PSMT, CNXC) open on "Partial picture" with no reaction history, because they're outside the universe and data/report-dates.json never reads their 8-Ks
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-24
pr: 432
by: critic
---

## Why
Critic 2026-12-24 07:00 UTC, build `f39a9d57`. The first reporters of 2027 are all company-dated (`o`) and run Jan 5–12. Their `/api/ticker` reads, paced 11 s apart between 07:05 and 07:20 UTC:

| Symbol | Report | Dated moves | Warning |
|---|---|---|---|
| RPM | Tue Jan 5 bmo | 0 of 4 | "Report dates for Q1, Q4, Q3, Q2 unavailable — their moves skipped." |
| MSM | Wed Jan 6 bmo | 0 of 4 | same |
| WS | Wed Jan 6 amc | 0 of 4 | same |
| JEF | Wed Jan 6 amc | 0 of 4 | same |
| CMC | Thu Jan 7 | 0 of 4 | same |
| LW | Thu Jan 7 bmo | 0 of 4 | same |
| AYI | Thu Jan 7 bmo | 0 of 4 | same |
| SNX | Thu Jan 7 bmo | 0 of 4 | same |
| PSMT | Wed Jan 6 amc | 0 of 4 | same |
| CNXC | Tue Jan 12 amc | 0 of 4 | same |
| KMX | (Dec 17, reported) | 1 of 4 | same |
| CAG, STZ | Jan 6 | 4 of 4 | none |

None of these is in `data/universe.json` or `data/report-dates.json`, except STZ. (CAG dated through Nasdaq, which answered for it.) So the sheet depends on Nasdaq's `earnings-surprise`, which keeps failing from Cloudflare for uncached symbols while `/api/health` still says `nasdaq ok:true` (0197). `/t/CMC` at 390×844 opens on the amber "Partial picture" box and "TYPICAL MOVE —" (`pw/p__t_CMC.png`). The share card still quotes "Beat 2 of its last 4", but there's no move to show. For a trader, the reaction history is the reason to open a sheet the week a company reports, and every early-January sheet is missing it.

The filings exist. Last critique's EDGAR read: RPM 06:52–06:57 ET ×4, MSM 06:39–07:13, JEF 16:17–16:19, LW 08:00–08:32, AYI 07:20–07:40, SNX 07:01–07:06, CMC 08:01–08:31. Today's: PSMT 15:06–16:14, CNXC four 2.02s. Every one is a domestic filer with four item 2.02 8-Ks in the last year.

## What
- Extend the committed 8-K days beyond the universe: `npm run settle:habits` (or the keeper's weekly step) also reads every symbol that the calendar lists in the next 45 days with a company notice (`o`) or the popular flag (`t: 1`), plus any company-dated report in the past 14 days (KBH, KMX). Write their report days and minutes to `data/report-dates.json`. EDGAR is read at build time only, as today: no new runtime host.
- Skip foreign filers with no 8-Ks, and say in the PR which symbols were skipped and why.
- Check the CIK of each symbol (0221: SEC's ticker map can point at a holding company).

## Acceptance criteria
- [ ] On production, `/api/ticker/{RPM,MSM,WS,JEF,CMC,LW,AYI,SNX,PSMT,CNXC}` each return ≥3 dated history rows with non-null moves and no "unavailable — their moves skipped" warning, read with Nasdaq failing (vitest with Nasdaq 503 for one of them).
- [ ] `/t/RPM` and `/t/CMC` at 390×844 show no "Partial picture" box, and "Typical move" is a number.
- [ ] The PR lists every symbol added to `report-dates.json`, with its four days and the session they settle.
- [ ] A unit test: every `o` row in the committed date overrides for the next 45 days is either in `report-dates.json` or in a named skip list with a reason.
- [ ] By Jan 4, before RPM reports, the critic finds no company-dated Jan 5–15 sheet with 0 dated moves.

## Test plan
The worker vitest and the coverage unit test above, in the shape of `tests/unit/sideFilings0211.test.ts`.

## Out of scope
The report-day figures for these companies (0222). Blank next-report hours (0207). The health probe (0197).
