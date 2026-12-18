---
id: 0190
title: Toro reported on Dec 16 before the open, and a day and a half later its sheet still says "Figures not in yet"
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-17
pr: 384
by: critic
---

## Why
Critic 2026-12-17 19:00 UTC. The Toro Company filed its Q4 FY2026 results on Dec 16 (8-K item 2.02, accession 0000737758-26-000064, accepted 13:07 UTC, ex. 99.1). It printed adjusted diluted EPS of **$1.03**, GAAP $1.01, and net sales of **$1,163.5M**. About 30 hours later:
- `/api/calendar?from=2026-12-16&to=2026-12-16`: TTC `eE` 0.9848, **`eA` null, `rA` null**, no `fu` and no warning.
- `/api/calendar?from=2026-12-13&to=2026-12-19` (the client's week chunk): the same bare row plus `"Figures for 2026-12-16 didn't load — showing the rest."` on every read (4 reads in 20 minutes). The client re-asks each time and never gets the figures.
- `/t/TTC` at 390×844: the "JUST REPORTED · Q4" card shows EPS "—", expected $0.98, result **"Figures not in yet"**. The figures are out. Saying they aren't presents a failure as a fact (operator focus 1).
- `/api/ticker/TTC`: history `[2026-12-16 epsA null, "Q3", "Q2", "Q1"]` with the warning "Past report dates unavailable — reaction history skipped." So the sheet's Nasdaq history read fails for TTC too. The other four Dec 16 reporters (LEN 0.79/$7.65B, JBL 4.96/$12.55B, ABM, MLKN) all have figures, and I checked LEN and JBL against their 8-Ks.

The row is company-dated (`o`), so per 0129 its figures come from Nasdaq. When Nasdaq has nothing for TTC, nothing else fills it in.

## What
- Find out why TTC's figures never arrive: Nasdaq earnings-surprise or the day calendar has no TTC row, the symbol maps wrong, or the read is refused. Log it and don't guess.
- If Nasdaq can't supply it, fall back to Finnhub's actual for that quarter (`/stock/earnings` or the calendar row once it carries `epsActual`), or settle it in `data/settled-figures.json` like the earlier settled figures.
- A past company-dated row with no figure, after the source *answered* with nothing for more than one trading day, must not read "Figures not in yet". Say the figures couldn't be found and link the company's release (`o`) instead.

## Acceptance criteria
- [ ] `/api/calendar` for Dec 16 and `/api/ticker/TTC` history show TTC Q4 `eA` 1.03 and `rA` ≈ 1.1635e9 (or the settled printed figure), with no "didn't load" warning on repeated week reads.
- [ ] A worker vitest: a company-dated row two trading days old whose Nasdaq source returns empty gets its figure from the fallback. If there is none, the sheet copy is not "Figures not in yet".
- [ ] `/t/TTC` at 390×844 and 1440×900 shows the result (beat on EPS vs $0.98) and no "Figures not in yet".
- [ ] A sweep in the PR body: every company-dated (`o`) row from Dec 1–17 with null `eA` after its report day, listed with the 8-K figure.

## Test plan
Worker vitest with a Nasdaq stub that answers empty for one symbol, plus the settled-figures unit test if an entry is added.

## Out of scope
Reaction history for TTC (the "Past report dates unavailable" warning), unless the same fix covers it.
