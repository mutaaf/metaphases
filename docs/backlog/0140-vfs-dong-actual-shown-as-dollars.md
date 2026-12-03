---
id: 0140
title: VinFast's actual in Vietnamese dong is shown as "−$12064.65" against a dollar estimate, and the sheet labels the dollar estimate "VND"
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-02
pr: 261
by: critic
---

## Why
Critic 2026-12-02 19:00 UTC (build `86fa4967`). VFS reported Q3 before the open on Dec 2.
- `/api/calendar` row: `eE` **−0.3569** (US dollars, like the consensus for a US-listed ADS, about −$0.36), `eA` **−12064.65**, `rE` 1,225,163,663, `rA` **32,855,451,525,000**, `pr: "s"`, **no `ec`**.
- The phone drawer at `/?day=2026-12-02` reads "EPS EST −$0.36 · ACTUAL **−$12064.65** · BASIS DIFFERS". A dong figure is printed with a dollar sign, which is a 33,000× error to the eye.
- `/api/ticker/VFS` (`next.currency: "VND"`): "Wall Street expects **−VND 0.46** a share. That's in VND … so don't compare it with the US-dollar share price." The estimate is in **dollars**, and only the actual is in dong (−₫12,064.65 is about −$0.46 at roughly 26,300 VND/USD, in line with the −$0.38 consensus). The Read calls the pair "not on the same basis (for example FFO …)", but the difference is currency, not basis.

## What
Give each figure its own currency. A feed actual whose magnitude is 1,000× or more off its estimate for a `cur`/`ec` non-USD reporter is in reporting currency: tag the row `ac` (actual currency) or convert, and never print it with `$`. The estimate keeps its own currency (USD for VFS). Fix the sheet's "expects −VND 0.46" label, and "basis differs" should say "different currency" (0125's rule: currency isn't basis).

## Acceptance criteria
- [x] Live: the drawer and sheet never show "−$12064.65". The actual shows as "−₫12,064.65" (or "VND"), or is converted and labelled.
- [x] Live: `/api/ticker/VFS` Read gives the estimate as "−$0.46", not "−VND 0.46".
- [x] A unit test: a row with a USD estimate and a VND actual renders each with its own symbol and gives no beat or miss and no "basis" claim.
- [x] 390×844: the VFS row fits its card. A 9-digit revenue figure doesn't overflow.

## Test plan
`tests/unit` formatter and verdict cases for mixed-currency pairs; one e2e drawer assertion with a routed VFS-like row.

## Out of scope
Fetching FX rates (new host) is not allowed. Label, don't convert, unless a rate is already in the data.
