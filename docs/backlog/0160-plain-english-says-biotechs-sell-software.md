---
id: 0160
title: The plain-English line says Amgen, AbbVie, Gilead and Moderna "sell software and tech services", and that THOR "makes cars"
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-10
pr: 316
by: critic
---

## Why
Critic 2026-12-10 07:00 UTC (build `a9f095e3`, deployed 04:02 UTC). In the plain-English lens the sheet opens with one sentence about what the company does (`whatTheyDo`, `shared/plain.ts:9-34`). Hype Check repeats it as "**What it is:**" (`src/pages/Check.tsx:91`), and that page's share text promises to "See what the company actually does". For nine of the biggest drug makers that sentence is wrong. On production at 390×844, `/t/AMGN` reads **"Amgen sells software and tech services."** (`shots/p_does_AMGN.png`).

The cause is rule order. `INDUSTRY` tests `/software|technology|information technology/i` (line 11) before `/pharma|biotech|health|…/i` (line 16), and "Biotechnology" contains "technology". Running `whatTheyDo` over every row of `data/universe.json` (633 names) by `ind` gives:

| `ind` | Line shown | Names | Right? |
|---|---|---|---|
| **Biotechnology** | "sells software and tech services" | **ABBV, AMGN, BIIB, GILD, INCY, MRNA** +3 (9) | ❌ |
| Automobiles | "makes cars or car parts" | F, GM, … **THO** (RVs) | ⚠ THOR makes RVs |
| Distributors / Trading Companies & Distributors / Building / Packaging / Professional Services / Commercial Services & Supplies / Consumer products / Diversified Consumer Services / Tobacco / Textiles, Apparel & Luxury Goods (~50 names) | "is a distributors company", "is a trading companies & distributors company", "is a building company" | GPC, FAST, GWW, URI, ALLE, DUOL, MO, LULU, NKE… | ⚠ the fallback reads as filler, not plain English |

A first-time investor can't tell that this line is a keyword guess. It's the first sentence under the name, so a wrong one costs more trust than a blank would.

## What
- Order `INDUSTRY` so specific health and biotech patterns match before the generic `technology` one, or anchor the tech pattern (`/^technology$|software|information technology/i`) so "Biotechnology" and "Health Care Technology" can't hit it.
- Give the fallback industries a real plain-English line ("sells parts and supplies to other businesses", "makes cigarettes and other tobacco", "makes clothes and shoes", …) instead of "is a {industry} company".
- For known misfits where the industry is wrong for the company (THO → "makes RVs and camper trailers"), allow a small per-symbol override map. Keep it short and sourced from the company's own description.
- One unit test runs `whatTheyDo` over every `data/universe.json` row and asserts that no biotech or pharma name maps to the software line and no line matches `/is an? .* company\.$/` for the industries above.

## Acceptance criteria
- [ ] `/t/AMGN`, `/t/MRNA`, `/t/ABBV` and `/check?s=GILD` at 390×844 in the plain-English lens say they work on medicines, not software.
- [ ] A vitest over all of `data/universe.json` has 0 rows where `ind` matches `/bio|pharma|health/i` and the line mentions software.
- [ ] 0 universe rows read "is a … company." for the ten fallback industries listed above.
- [ ] `/t/THO` doesn't say "cars".
- [ ] Works at 390×844 and 1440×900 (the line still fits in two lines under the name).

## Test plan
`shared/plain.test.ts`: the universe sweep above, plus explicit cases for "Biotechnology", "Health Care Technology", "Technology" (still the software line) and "Automobiles".

## Out of scope
Writing per-company descriptions for the whole universe. The trader lens (it doesn't show this line).
