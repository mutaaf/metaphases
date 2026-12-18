---
id: 0181
title: Check last quarter's EPS against each company's own release for every report Dec 22 – Jan 23
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-15
pr: 379
by: scout
---

## Why
0171 read every 8-K for Dec 14–23 and found 4 of 19 rows (21%: ORCL, MU, JBL, FCEL) quoting a Nasdaq figure the company never printed, each one a separate ticket. The next window starts Dec 22 (PAYX) and runs into bank and early-January season (BLK, JPM, C, WFC, MS, BAC, DAL, JBHT, TSM, STT, USB, CFG, BNY and others, 18 rows in Jan 11–16 alone). Banks print an adjusted and a GAAP figure often enough that the vendor's pick can differ from the headline. Checking before the reports land is cheaper than fixing a wrong miss the morning after.

## What
- List every company `/api/calendar` returns for 2026-12-22 → 2027-01-23. For each, read the last quarter's release (investor-relations page or the 8-K) and compare the printed EPS to what `/api/ticker/<SYM>` history shows as `epsA`.
- Where they differ and the company printed a figure the sheet doesn't show, file a P0 ticket per company in the 0173/0175 shape. Where the sheet matches, record it in the sweep's PR and in `docs/CHANGELOG.md` like 0171 did.
- Add or refresh `checked` stamps on any override within 14 days of its date (see the Dec 14 lesson on `validateOverrides`).

## Acceptance criteria
- [ ] Every row in the window is listed with the release it was read from and "matches" or a ticket id.
- [ ] No override is left with a `checked` more than 30 days old inside its 14-day window.
- [ ] `npm run check` passes.

## Test plan
No new code test unless an override changes; if one does, extend its existing unit test with the printed figure.

## Out of scope
Fixing the mismatches themselves (one ticket per company).

## Builder notes (2026-12-18)
Production `/api/calendar` for 2026-12-22 → 2027-01-23, read a week at a time with no `warnings`: **68 rows**. For each, the newest `history` row of production `/api/ticker/<SYM>` was compared with the company's last results filing (data.sec.gov submissions: 8-K with item 2.02, or 6-K, within ±3 days of the report; ex. 99.1 read and the figure found next to per-share wording).

**64 match a printed figure, 3 don't (P0 tickets 0193 FITB, 0194 NTRS, 0195 BMNR), 1 has nothing to compare (KARO).**

Caveat: during the sweep (00:40–01:40 UTC) Nasdaq's `earnings-surprise` answered 503 for every symbol not already in the edge cache, so 47 of 68 sheets warned "Past report dates unavailable" and showed the data feed's figure (`date` reads "Q3" instead of a day). Those rows say "down (feed figure)" below; their match is the feed's figure against the release. When Nasdaq answers again its figure leads, so the critic should re-read those 47 and, where Nasdaq's `epsA` differs from the feed's, check it against the same filing.

Overrides: CAG and WS (Jan 6) would have tripped `validateOverrides`' 30-day gate on Jan 8 and Jan 9. Both notices were re-read unchanged today (`checked` 2026-12-17, New York date), which holds until **Jan 16**; their 14-day tail runs to Jan 20, so they must be re-read once more between Dec 21 and Jan 16 (ticket 0196). PAYX and KBH (Dec 22) hold through their tails.

| Report | Ticker | Sheet `epsA` | Nasdaq at sweep | Filing (item 2.02 8-K / 6-K) | Result |
|---|---|---|---|---|---|
| 12-22 | KBH | 1.05 | down (feed figure) | 0000795266-26-000068 | matches |
| 12-22 | PAYX | 1.34 | down (feed figure) | 0000723531-26-000004 | matches |
| 01-04 | LW | 0.75 | up | 0001679273-26-000051 | matches |
| 01-05 | JEF | 1.08 | down (feed figure) | 0000096223-26-000028 | matches |
| 01-05 | MSM | 1.45 | down (feed figure) | 0001003078-26-000108 | matches |
| 01-05 | STZ | 3.74 | up | 0000016918-26-000039 | matches |
| 01-06 | AYI | 5.77 | down (feed figure) | 0001144215-26-000047 | matches |
| 01-06 | CAG | 0.41 | up | 0000023217-26-000052 | matches |
| 01-06 | CMC | 2.09 | up | 0000022444-26-000053 | matches |
| 01-06 | PSMT | 1.21 | down (feed figure) | 0001041803-26-000041 | matches |
| 01-06 | RPM | 1.98 | down (feed figure) | 0001193125-26-414916 | matches |
| 01-06 | SNX | 5.68 | down (feed figure) | 0001628280-26-063314 | matches |
| 01-06 | WS | 0.57 | down (feed figure) | 0001968487-26-000032 | matches |
| 01-11 | BNY | 2.37 | up | 0001390777-26-000104 | matches |
| 01-11 | CNXC | 2.92 | down (feed figure) | 0001803599-26-000147 | matches |
| 01-11 | DAL | 1.72 | up | 0000027904-26-000035 | matches |
| 01-13 | BLK | 15.93 | down (feed figure) | 0001193125-26-420979 | matches |
| 01-13 | BMNR | 7.40 | down (feed figure) | 10-K 0001628280-26-072846 | **0195** (10-K only: FY $(13.11) GAAP, $(0.18) adj) |
| 01-13 | JBHT | 1.82 | up | 0001437749-26-032715 | matches |
| 01-13 | TSM | 4.60 | up | 0001046179-26-000726 | matches (US$4.60 per ADR) |
| 01-14 | C | 2.85 | up | 0001104659-26-115323 | matches |
| 01-14 | JPM | 5.75 | up | 0001628280-26-065582 | matches ($5.75 ex significant item; $5.57 GAAP is `lastA`) |
| 01-14 | MS | 3.03 | down (feed figure) | 0000895421-26-000288 | matches |
| 01-14 | WFC | 1.87 | down (feed figure) | 0000072971-26-000318 | matches |
| 01-15 | BAC | 1.08 | down (feed figure) | 0000070858-26-000481 | matches ($1.08 ex notable items; $0.91 GAAP) |
| 01-15 | CFG | 1.41 | up | 0000759944-26-000206 | matches |
| 01-15 | STT | 3.69 | up | 0000093751-26-000592 | matches |
| 01-15 | USB | 1.34 | up | 0000036104-26-000054 | matches |
| 01-18 | DHI | 2.67 | down (feed figure) | 0000882184-26-000119 | matches |
| 01-18 | IBKR | 0.67 | down (feed figure) | 0001381197-26-000154 | matches |
| 01-18 | KARO | — | down (feed figure) | 0001213900-26-110687 | no EPS on the sheet (foreign filer, 6-K); nothing to compare |
| 01-18 | MMM | 2.50 | up | 0000066740-26-000308 | matches |
| 01-18 | NFLX | 0.87 | down (feed figure) | 0001065280-26-000290 | matches |
| 01-18 | PNC | 4.97 | down (feed figure) | 0001628280-26-065936 | matches |
| 01-18 | PNFP | 2.69 | down (feed figure) | 0002082866-26-000087 | matches |
| 01-18 | UAL | 2.54 | down (feed figure) | 0000100517-26-000184 | matches |
| 01-19 | ALLY | 1.34 | down (feed figure) | 0001193125-26-425698 | matches |
| 01-19 | CACI | 7.66 | down (feed figure) | 0001628280-26-066740 | matches |
| 01-19 | FAST | 0.35 | down (feed figure) | 0000815556-26-000046 | matches |
| 01-19 | FITB | 0.95 | down (feed figure) | 0000035527-26-000229 | **0193** (prints $0.90 GAAP, $1.13 adj) |
| 01-19 | HAL | 0.60 | down (feed figure) | 0000045012-26-000070 | matches |
| 01-19 | KMI | 0.35 | up | 0001506307-26-000130 | matches |
| 01-19 | KNX | 0.83 | down (feed figure) | 0001492691-26-000065 | matches |
| 01-19 | MTB | 5.08 | up | 0000036270-26-000057 | matches ($5.08 net operating; GAAP is `lastA`) |
| 01-19 | PLD | 0.86 | down (feed figure) | 0001193125-26-422375 | matches (GAAP net earnings $0.86; a REIT, FFO basis) |
| 01-19 | SCHW | 1.69 | down (feed figure) | 0000316709-26-000035 | matches |
| 01-19 | TEL | 3.14 | down (feed figure) | 0001104659-26-119326 | matches |
| 01-19 | TRV | 9.18 | down (feed figure) | 0000086312-26-000180 | matches |
| 01-20 | AA | 1.82 | down (feed figure) | 0001193125-26-422891 | matches |
| 01-20 | ABT | 1.42 | down (feed figure) | 0001628280-26-066601 | matches |
| 01-20 | ALK | -0.31 | down (feed figure) | 0000766421-26-000046 | matches (adj. $(0.31)) |
| 01-20 | COF | 6.69 | down (feed figure) | 0000927628-26-000142 | matches |
| 01-20 | CSX | 0.57 | down (feed figure) | 0000277948-26-000039 | matches |
| 01-20 | FCX | 0.88 | up | 0000831259-26-000045 | matches |
| 01-20 | GE | 2.25 | up | 0000040545-26-000063 | matches |
| 01-20 | HBAN | 0.38 | up | 0000049196-26-000084 | matches |
| 01-20 | INTC | 0.52 | up | 0000050863-26-000188 | matches |
| 01-20 | ISRG | 3.00 | down (feed figure) | 0001035267-26-000067 | matches |
| 01-20 | KEY | 0.51 | down (feed figure) | 0000091576-26-000020 | matches |
| 01-20 | MKC | 0.86 | down (feed figure) | 0000063754-26-000326 | matches |
| 01-20 | ORI | 0.73 | down (feed figure) | 0000074260-26-000100 | matches |
| 01-20 | PG | 2.00 | down (feed figure) | 0000080424-26-000250 | matches |
| 01-20 | TFC | 1.16 | up | 0000092230-26-000108 | matches |
| 01-21 | BAH | 1.76 | down (feed figure) | 0001628280-26-066971 | matches |
| 01-21 | FCNCA | 55.37 | down (feed figure) | 0000798941-26-000041 | matches |
| 01-21 | NTRS | 3.19 | down (feed figure) | 0000073124-26-000063 | **0194** (prints $3.40) |
| 01-21 | SLB | 0.64 | down (feed figure) | 0001193125-26-429435 | matches |
| 01-22 | RF | 0.71 | down (feed figure) | 0001281761-26-000063 | matches |
