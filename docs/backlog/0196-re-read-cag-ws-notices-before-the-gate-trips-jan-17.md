---
id: 0196
title: Re-read the Conagra and Worthington Steel Jan 6 notices between Dec 21 and Jan 16, or CI on main turns red Jan 17–20
status: ready
priority: P1
size: S
lens: tech-health
created: 2026-12-18
pr:
by: builder
---

## Why
`validateOverrides` fails once an override is within 14 days after its date and its `checked` stamp is more than 30 days old. CAG and WS (both Jan 6, 2027) were re-read on 2026-12-17 (0181), which holds until Jan 16. Their 14-day tail runs to Jan 20, so `dateOverrides.test.ts` (on New York's real date) turns `main` red on Jan 17 unless they are re-read again. Their `checked` can't be later than the day it's read, so the read must happen on or after Dec 21 (Jan 20 − 30 days).

## What
- On or after 2026-12-21 (and by 2027-01-16), re-read both sources in `data/date-overrides.json` (CAG's PR Newswire copy, WS's Business Wire copy) and set `checked` to New York's date. If the date or session changed, fix the entry and its unit test (0199/0200 tests take `checked` from the file).
- 0199 (2026-12-18) added nine more entries checked 2026-12-18, whose gate also lapses on 2027-01-17: STZ, RPM, MSM, JEF, PSMT (Jan 5–6), LW, AYI, SNX (Jan 7), and CFG, STT (Jan 15, tails to Jan 29). Re-read all eleven in one PR **on or after 2026-12-30** (Jan 29 − 30 days) and by 2027-01-16. That single read covers CAG and WS too.
- 0200 (2026-12-19) added 25 entries checked 2026-12-19, whose gate lapses on 2027-01-19: PNC (Jan 15), DHI (Jan 19), NFLX, NTRS, PLD (Jan 21), PG, RF (Jan 22), ARE (Jan 25), COF, HAL, JNJ, NOC, PKG, PPG (Jan 26), T, STLD, NUE (Jan 27), CMCSA, DOV, VLO, WY (Jan 28), AXP, CHTR, REGN (Jan 29), IP (Feb 2). One read covers an entry only when it falls on or after its date − 16 days, so the Jan 29 entries need a read on or after Jan 13, and IP needs one on Jan 17 or 18 (or a second read). A single PR on **Jan 13–16** covers everything here except IP; IP needs its own re-read on Jan 17–18, or drop it if the notice can't be re-read.
- While there, list any other override whose date + 14 days runs past its `checked` + 30 and re-read it in the same PR.

- 0203 (2026-12-21) re-read CAG's notice (unchanged) and stamped `checked: 2026-12-21`, which holds CAG through its tail (Jan 20). WS still needs its read.

- 2026-12-28 (builder): re-read the nine Jan 5–7 notices (WS, STZ, RPM, MSM, JEF, PSMT, LW, AYI, SNX), all unchanged, and stamped `checked: 2026-12-28`. That holds each through its 14-day tail (Jan 19–21), so CAG and these nine need nothing more. The scratch loop's first failure moved from Jan 17 (WS) to Jan 18 (CFG, STT). **Still to do:** CFG and STT (Jan 15) on or after Dec 30; the 0200 set (checked 12-19) on Jan 13–16, IP on Jan 17–18; the banks checked 12-21 (BNY, C, GS, JPM, MS, USB, WFC; they lapse Jan 21) and CNXC, DAL (checked 12-23; they lapse Jan 23) need reads by those dates, on or after their date − 16 days. The ticket stays `ready` until the loop runs clean to Feb 16.

- 2026-12-29 (builder): re-read JPM, C, WFC, MS (Jan 14) and CNXC, DAL (Jan 12), all unchanged, and stamped `checked: 2026-12-29`, which holds each through its 14-day tail (Jan 26–28). The scratch loop's first failure is still Jan 18 (CFG, STT). **Still to do:** CFG and STT (Jan 15) on or after Dec 30; BNY, USB (Jan 15) on or after Dec 30 and GS (Jan 19) on or after Jan 3, all by Jan 20; the whole 0200 set (checked 12-19) by Jan 18, which leaves the Jan 29 entries a Jan 13–18 window (PNC, DHI, NFLX can be read from Dec 30 / Jan 3 / Jan 5), and IP on Jan 17–18.

- 2027-01-01 (builder): re-read CFG, STT, PNC, BNY and USB (all Jan 15), all unchanged, and stamped `checked: 2027-01-01`, which holds each through its tail (Jan 29). The scratch loop's first failure moved from Jan 18 to Jan 19 (the 0200 set checked 12-19). **Still to do:** GS (Jan 19) on or after Jan 3 and by Jan 20; DHI (Jan 19) from Jan 3, NFLX (Jan 21) from Jan 5, and the rest of the 0200 set by Jan 18, with the Jan 29 entries read Jan 13–18; IP on Jan 17–18.

- 2027-01-02 (builder, 0256): added 15 entries checked 2027-01-02, whose gate lapses on 2027-02-02 (checked + 30 days). BAC (Jan 15) holds through its tail. The others need one re-read on or after date − 16 days and by Feb 1: MTB, FITB, IBKR, UAL (Jan 19) from Jan 3; KEY, TFC, PNFP (Jan 20) from Jan 4; TRV, GE (Jan 21) from Jan 5; SLB, ALLY (Jan 22) from Jan 6; CSX, MKC (Jan 28) from Jan 12; BAH (Jan 29) from Jan 13. A single read on Jan 13–18 covers all of them together with the 0200 set. The acceptance loop now runs to Feb 12 (BAH's tail) as well as Feb 16. A day-by-day `validateOverrides` loop (0256 review) has the 15 new entries passing through Feb 1, then going red in turn from Feb 2 (MTB, FITB, IBKR, UAL) to Feb 12 (BAH) unless they are re-read. BAC never trips.

## Acceptance criteria
- [ ] `validateOverrides(file, d)` returns no errors for every `d` from today through 2027-02-16 (IP's tail, 0200) (a scratch loop is enough; record it in the PR).
- [ ] `npm run check` passes.

## Test plan
No new test: the existing `dateOverrides.test.ts` gate is the check. Run it with a scratch loop over the coming dates.

## Out of scope
Changing the 30-day gate.
