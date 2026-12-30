---
id: 0243
title: Goldman Sachs (confirmed Jan 19) has no EPS or revenue estimate, the only row of 186 in Jan 16–31, because Nasdaq is its only estimate source
status: shipped
priority: P1
size: M
lens: data-quality
created: 2026-12-29
pr: 486
by: critic
---

## Why
Critic 2026-12-29 19:00 UTC, build `f9f03011`. `/api/ticker/GS` `next` = `{date: "2027-01-19", session: "bmo", epsE: null, revE: null, estMissing: "unreached", call: "9:30 a.m. ET", confirmed: <goldmansachs.com release>}`. The phone sheet (`pw/p__t_GS.png`) shows EPS EST "—", REVENUE EST "—" and "Couldn't reach the estimate source just now…". Finviz's quote page lists EPS next Q **15.37** for the same report.

- `/api/calendar?from=2027-01-16&to=2027-01-31`: 186 rows, and **GS is the only one with `eE: null`**.
- GS's row exists only through `data/date-overrides.json` (note: "Finnhub had no Q4 2026 row at all; its next GS row was Apr 12"). So the feed never supplies an estimate, and the 0191 fallback (Nasdaq's earnings calendar) has answered 520 for about 120 h (`/api/health`).
- `data/est-snapshots.json` (harvested 2026-12-27) has no GS entry, so the post-print grade will have no bar either. On Jan 19 the sheet would grade Goldman's actual against nothing.

The copy is honest, but a trader opening the bank-week setup sees a blank where the number belongs. In the test portfolio, GS was the largest single report in Compass ($10K).

## What
- Give override rows whose feed has no row for that quarter a second estimate path that doesn't depend on Nasdaq's live calendar. Options, cheapest first: (a) Finnhub's row for the same symbol and quarter/year on a different date, if it exists in any cached range read; (b) `scripts/snap-estimates.ts` also records override symbols' Nasdaq consensus whenever it can reach Nasdaq (it runs outside Cloudflare), and the worker reads `est-snapshots.json` for an override row with no live estimate, labelled with its as-of date; (c) a hand-entered seed in `est-snapshots.json` with the URL it was read from (the file's `_readme` allows this).
- Whichever path, label where and when the number came from. Never present an old snapshot as live.

## Acceptance criteria
- [ ] On production, before 2027-01-12, `/api/ticker/GS` `next.epsE` is non-null and within 5% of a public consensus read the same day (Finviz/Nasdaq), on two reads ≥ 30 min apart, **or** the PR shows that no allowed source has one.
- [ ] `/api/calendar` GS row on 2027-01-19 carries the same `eE` as the sheet.
- [ ] If the figure comes from a snapshot, the sheet says so with its date (e.g. "consensus as of Jan 8"), at 390×844 and 1440×900.
- [ ] A worker vitest: an override row with no feed row and Nasdaq failing gets its estimate from the new path, and still shows the "couldn't reach" copy when that path is empty too.

## Test plan
Worker vitest as above. The fixture e2e is unchanged unless the sheet copy changes.

## Out of scope
Fixing Nasdaq's 520 (0233's breaker). The WS estimate gap (P2).
