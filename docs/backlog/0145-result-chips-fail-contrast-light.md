---
id: 0145
title: The BEAT, MIXED and MISS result chips fail 4.5:1 contrast in the light theme (MIXED is 3.06:1), and they carry the calendar's main verdict
status: shipped
priority: P1
size: S
lens: accessibility
created: 2026-12-05
by: critic
pr: 293
---

## Why
Critic 2026-12-05 07:00 UTC. The result chips are the calendar's core verdict ("MIXED +3%", "MISS −1%"). They're small mono capitals (about 11 px) set in the result colour on a tint of the same hue (`src/styles/calendar.css:31-33`, tokens in `src/styles/base.css:14-19`). Measured live in the Dec 3 phone drawer (`/?day=2026-12-03`, 390×844, `shots/p_light_day1203_chips.png`) and from the tokens:

| Chip | Text / background | Ratio |
|---|---|---|
| MIXED | `--mixed` #b0771b on `--mixed-bg` #f2e5cc | **3.06:1** |
| MISS | `--miss` #bf3a2b on `--miss-bg` #f3d9d4 | **4.07:1** |
| BEAT | `--beat` #1f7a4d on `--beat-bg` #dcebe1 | **4.31:1** |

WCAG AA needs 4.5:1 for text this size. Dark theme passes (5.40 / 6.48). 0142 gave the new "in line" chip 13–14:1, so the neutral chip is now the most readable one and the verdict chips are the hardest to read. MIXED is the most common verdict in the week (KR, DG, BF.B on Dec 3). The same tokens tint the `.lk.res-*` link chips (`base.css:170-172`).

## What
Darken the light-theme `--beat`, `--mixed` and `--miss` text colours (or lighten their `-bg` tints) until each chip passes 4.5:1. Keep the almanac palette: same hues, just deeper ink. Check every place these tokens colour text on paper too (`.pos`, `.neg`, Market Mood tones, sheet surprise cells), so nothing drops below 4.5:1 on `--paper` or `--paper-2`.

## Acceptance criteria
- [ ] Light and dark themes: `.chip.res-beat`, `.chip.res-mixed`, `.chip.res-miss` and `.lk.res-*` each reach ≥ 4.5:1 text vs background, measured by an e2e test with computed styles (not just the token values).
- [ ] `--beat`/`--mixed`/`--miss` text on `--paper` and `--paper-2` stays ≥ 4.5:1 in both themes (unit test over the tokens).
- [ ] Screenshots of the Dec 3 drawer at 390×844 in both themes in the PR. Chips stay recognisably green, amber and red.

## Test plan
Extend the 0142 contrast test (it already checks the in-line chip) to the three result chips and the link chips.

## Out of scope
Changing chip shape, size or wording.

## Builder notes (2026-12-07)
Light-theme ink deepened, same hues (HSL lightness only): `--beat` #1f7a4d → #1c6e45, `--mixed` #b0771b → #845914, `--miss` #bf3a2b → #ac3427. Chip ratios now 5.06 / 4.93 / 4.79 (were 4.31 / 3.06 / 4.07); on `--paper` 5.63 / 5.54 / 5.78, on `--paper-2` 4.82 / 4.75 / 4.96. `--paper-2` is the binding constraint, so lightening the tints alone could not pass. The tints and the dark theme are unchanged (dark already passed). `public/guide/index.html` carries its own copy of the tokens and was updated to match. Tests: `tests/unit/resultContrast0145.test.ts` (tokens vs chip tint, paper, paper-2, both themes, hue kept), `tests/e2e/result-contrast.spec.ts` (computed styles of the drawer chips on Oct 15–22 and the legend's `.lk.res-*`, both themes).
