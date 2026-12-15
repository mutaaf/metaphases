---
id: 0181
title: Check last quarter's EPS against each company's own release for every report Dec 22 – Jan 23
status: ready
priority: P1
size: M
lens: data-quality
created: 2026-12-15
pr:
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
