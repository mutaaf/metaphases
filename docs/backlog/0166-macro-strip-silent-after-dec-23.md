---
id: 0166
title: The economic strip goes silent after Dec 23 until the Jan 27 FOMC: say the dates aren't published yet instead of looking like a quiet month
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-12
pr: 348
by: scout
---

## Why
Scout 2026-12-12. Live `/api/macro` lists, for Dec 2026 to Jan 2027: Dec 1 JOLTS, Dec 4 jobs, Dec 9 FOMC, Dec 10 CPI, Dec 15 PPI, Dec 16 retail sales, Dec 23 PCE and GDP, then **nothing until the Jan 27 FOMC**. The December jobs report (first week of January) and January's CPI and retail sales are absent. They are not cancelled: the FRED release-date feed simply hasn't published them yet (`worker/index.ts` `macro()` asks FRED for `realtime_end = today + 150 d`, and FRED publishes the next year's schedule late). A glancer paging through the first two weeks of January sees earnings with no economic dates beside them and reads it as "nothing is released", which is a failure shown as a fact (focus item 1). Earnings and the macro strip should agree on what they know: the Dec 14–23 week is fine; Dec 24 onward is not known.

## What
Compute the last date FRED returned across the jobs/CPI/retail releases (`knownThrough`) and return it on the `/api/macro` body. Where the strip or the day drawer covers a day after `knownThrough` and before the next FOMC, show one muted line: "Jobs, inflation and retail-sales dates for this stretch aren't published yet." Don't invent dates. Files: `worker/index.ts` (`macro()`), `shared/types.ts` (`MacroResponse`), `src/components/MacroStrip.tsx`.

## Acceptance criteria
- [ ] `/api/macro` includes `knownThrough` (ISO) and, with FRED mocked to end Dec 23, the strip for Jan 4–8 shows the "aren't published yet" line, never a blank.
- [ ] FOMC rows from `shared/market.ts` don't count toward `knownThrough` and still show.
- [ ] A day with real releases never shows the line; days before `knownThrough` are unchanged.
- [ ] If FRED fails outright, the existing warning wins and the line isn't shown twice.
- [ ] Works at 390×844 (no horizontal scroll, ≥40px targets) and 1440×900.

## Test plan
Vitest on the `knownThrough` computation (FRED fixtures ending Dec 23, ending Jan 8, empty). Playwright on the fixture clock: the strip's Jan week shows the line; the Dec 14 week doesn't.

## Out of scope
Fetching dates from another host (BLS isn't on the allowed list), and Jobless claims or other weekly series.
