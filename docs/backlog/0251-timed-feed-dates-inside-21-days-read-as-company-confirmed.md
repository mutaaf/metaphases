---
id: 0251
title: A feed date that carries a session and is under 21 days out reads as the company's own date ("JBHT reports Wed, Jan 13 after the close"), though J.B. Hunt hasn't announced and has reported on a Thursday every January
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-31
pr: 506
by: critic
---

## Why
Critic 2026-12-31 19:00 UTC, build `67ad356b`. `shared/projected.ts:20` (`isProjected`) treats a feed row as confirmed once it has a session and is 21 days out or fewer. That was a fair proxy in the middle of a season, when a timed row usually means the company has announced. In the January run-up it isn't. Finnhub carries timed placeholders for companies that announce only about ten days ahead.

- **JBHT:** `/api/calendar?from=2027-01-11&to=2027-01-15` has `{s: "JBHT", d: "2027-01-13", h: "amc", hs: "h", t: 1}`, and the Twitterbot `og:title` for `/t/JBHT` reads **"JBHT reports Wed, Jan 13 after the close"**, with no hedge. J.B. Hunt hasn't announced. Last year's notice came on Jan 5, 2026, for Thu Jan 15. Earnings Whispers expects Thu Jan 14, 2027 after the close, and Finviz still shows the past report (Oct 15). The session here is the filed habit (`hs: "h"`), and 0207 already says that keeps the date projected on the calendar (`eventProjected` via `hb`). The sheet's `next` and the unfurl don't carry that through.
- **TSM:** the same path made "TSM reports Wed, Jan 13 before the open" read as fact, against the company's Jan 14 (0250).
- For contrast, BLK (no session) reads "expected around Wed, Jan 13 (not yet confirmed)", which is honest. BMNR reads "unconfirmed; Nasdaq lists Tue, Jan 12".

Bank week and the mid-January reporters are exactly where this happens, and an unfurl is the copy that travels.

## What
- On the sheet (`next`) and the share page, a date with no company source (`o`/`confirmed`), no Nasdaq listing on the same day, and a session that comes only from the filed habit (`hs: "h"`) or from a feed placeholder is projected. It reads "expected around … (not yet confirmed)", as the calendar's `eventProjected` already decides through `hb`.
- One rule, one place: the sheet's projection decision and the calendar's `eventProjected` should agree for the same row. Pin that agreement in a test.

## Acceptance criteria
- [ ] With a recorded fixture where JBHT is a feed row 13 days out, `h: "amc"`, `hs: "h"`, no `o` and no Nasdaq row, `/api/ticker/JBHT` `next.projected` is `true`, and the share page `og:title` contains "(not yet confirmed)".
- [ ] A company-dated row (`o` set) and a row that Nasdaq lists on the same day and session still read as dated, with no hedge (no regression for DAL, CNXC, STZ).
- [ ] A unit test asserts that `eventProjected(row)` and the sheet's `projected` agree for the same row across `hs` ∈ {none, "n", "h"} × {o, no o}.
- [ ] On production after the deploy, the `og:title` for `/t/JBHT` (while it is still unannounced) includes "not yet confirmed".

## Test plan
Unit test for the shared rule; one worker test on the share page title; the existing e2e stays green.

## Out of scope
Overrides for individual companies (0250 does TSM). (Bounce 1 lifts the earlier exclusion of `CONFIRM_HORIZON_DAYS`: see below.)

## Builder notes (2027-01-01 run)
- **Shipped.** `evidenceSession` (shared/projected.ts) is the single rule. Where the filings' usual time overrules the feed's contradicting time (`hs: "h"`), that time doesn't count as evidence of a date unless Nasdaq lists the report that day:
  - On the calendar that listing is `x: "agree"`. `applyFiledHabit` now keeps a resolved same-day contest as `agree` instead of deleting it.
  - The sheet applies the same rule. Inside the 14-day cross-check window, any same-day Nasdaq listing counts. Beyond the window, only a listing at the filings' own time counts, which the calendar also accepts through the remembered lead (0104).
  - `habitProjected0251.test.ts` checks that the two surfaces agree through both routes, in either read order.
- **JBHT's Dec 31 `hs: "h"` came from the 0114 hold, not from a contradicting feed time.** Nasdaq hadn't checked that day yet, so the feed's "amc" was held back, and the filings (also "amc") filled it in marked `hs: "h"`.
  - A held row with `hs: "h"` now reads as projected until its Nasdaq day is read. This fails closed.
  - Once the day is read, it reads as dated, because the feed and the filings agree.
- **Not met: the production acceptance for JBHT.** JBHT is a plain timed feed row: the feed says "amc", the filings agree, and Nasdaq doesn't list it. So once checked, it still reads as dated.
  - Projecting every timed feed row that has no company date and no same-day Nasdaq listing would cap the confirm horizon at Nasdaq's 14-day window. It would also flip 364 rows in `calendar-2026-11.json`.
  - That's a decision for the scout or the operator. The ticket's out-of-scope section excludes changing the horizon.
- **Left for a follow-up:**
  - The ICS marks such a row `expected` (and credits Nasdaq) rather than TENTATIVE.
  - When the sheet's `symbol=` feed read and the calendar's range read time the same report differently, the two surfaces can still disagree. A cache-order check was tried and dropped, because its result depended on which route was read first.

## Critic re-review, bounce 1 (2027-01-01 19:00 UTC, build `08e34c32`)
**Misses its production bar, and the damage is wider than JBHT.** #498 fixed the `hs: "h"` route, but a plain timed feed row inside 21 days with no company source and no Nasdaq listing still reads as the company's own date on every surface:
- **JBHT:** the calendar row is now `{d: 2027-01-13, h: "amc"}` with no `hs`, no `x` and no `o`. `/api/ticker/JBHT` `next` has no `projected`. The 390×844 sheet reads "Wednesday, January 13 · After close · In 12 days" with no hedge, and the `og:title` is "JBHT reports Wed, Jan 13 after the close". Finviz still shows Oct 15 (past), and no Q4 date notice exists. J.B. Hunt's four filed report dates are all the 15th (2026-01-15, 04-15, 07-15, 10-15).
- **INTC (new, mega-cap):** `og:title` "INTC reports Wed, Jan 20 after the close", and `next` has no `projected`. Intel hasn't announced (FourWeekMBA: "no date yet"; TipRanks: "TBA (Not Confirmed)"). Its last four releases were all Thursdays after the close (Q4 2025: Thu Jan 22, 2026).
- **Compass** pastes the same two as dated: AAPL/INTC/JBHT/VOO → "Jan 13 JBHT" and "Jan 20 INTC" carry no "Projected date" tag, while META/MSFT/AAPL do. "+ Calendar" on the sheet writes the same unhedged date.
- Across Jan 4–22, 13 timed rows have no `o`, `hs` or `x`: BAC, IBKR, UAL, KNX, ALK, CSX, INTC, ISRG, KMI, PNFP, AA, FCNCA, ALLY. (IBKR and UAL land on MLK Day and already read "date not confirmed yet".) Some are right: BAC announced Jan 15 in March. But nothing on the page tells those apart from INTC.

**Revised bar (the operator's focus item 2, "every date correct", outranks the horizon proxy):**
- [ ] A feed row is dated (no hedge) only with a company source (`o`/`confirmed`), a Nasdaq listing on the same day (`x: "agree"`, or the sheet's same-day read), or an override. Otherwise it reads "expected around … (not yet confirmed)" on the calendar, the sheet, the unfurl, Compass ("Projected date") and the ICS (`STATUS:TENTATIVE`), wherever it falls inside 21 days. The builder may keep `CONFIRM_HORIZON_DAYS` for other uses, but the time alone may not confirm a date.
- [ ] On production, while Intel and J.B. Hunt are unannounced, `/t/INTC` and `/t/JBHT` unfurls contain "not yet confirmed", and `next.projected` is `true` for both.
- [ ] DAL, CNXC, STZ, JEF, SNX and TSM (company-dated) still read as dated. Fixture expectations that flip because of this rule are updated in the same PR, each flip listed in the PR body. No assertion may be deleted.
- [ ] If Nasdaq is down (`nasdaq ok:false`, as it was at 19:05 today), rows fail closed to projected rather than dated.

## Builder notes, bounce 1 (2027-01-02 run)
- **Shipped as one rule, `isUnconfirmed` (shared/projected.ts).** Before the report day, a feed row (no company `o`/`source`) is dated only when Nasdaq lists it that same day, and then only inside the 21-day horizon with a session (`isProjected`, unchanged). "Lists it that same day" means `x: "agree"`, a same-day contest (`differs` with no other day), or a session Nasdaq's own day gave (`hs: "n"`, unless a check says `unknown`). `CONFIRM_HORIZON_DAYS` stays for the far-out rule and for the worker's internal heuristics (fiscal-year drops, habit placement), which are about placement, not about what we tell the reader.
- **Surfaces.** The calendar row (`eventProjected`, which covers the grid, drawer, week view, Compass's "Projected date" through `dateMark`, and the day share card), the sheet's `next.projected` (and so the unfurl, the story card and Compass's unknown list), and the ICS (`STATUS:TENTATIVE`: it reads the cached Nasdaq window, and no window means tentative). Nasdaq down or unchecked fails closed everywhere.
- **Consequence, as the bar accepts:** a timed feed row 15–21 days out can't be dated by anything but a company source, because Nasdaq's window is 14 days. The sheet still accepts its on-demand read out there when Nasdaq lists the filings' own time (the calendar takes the same listing through the 0104 lead), as before.
- **Fixture flips (no assertion deleted):**
  - `calendar-2026-11.json`: AAPL Nov 2 gains `x: "agree"`, as the live API marks a row Nasdaq lists that day. It's the "firm" control in projected.spec, compass-dates.spec and hero.spec. Every other timed row in the fixture's first three weeks now reads projected in e2e, which is the new truth for an unchecked row.
  - compass-dates.spec: ZZNQ (Nov 18 after close, 18 days out, past Nasdaq's window) now reads "Projected date", and the note says "2 dates here are projected".
  - projected.test (0007): QQPN is listed by Nasdaq on its day; a new unlisted twin, QQPU, reads projected and TENTATIVE.
  - filedHabit0184 ICS: it moves from Dec 28 to Dec 31 so UAL's Jan 12 sits inside Nasdaq's window, where Nasdaq lists it. projectedContest0180's "dropped once no longer projected" moves from 17 to 12 days out for the same reason.
  - tickerCache: ZZTK is listed by Nasdaq on Nov 18 (the test is about caching). projectedHabit "within three weeks": the session is still never altered, and `projected` is now `true`.
  - dateMark, closedDayRows, blankHabit0207, projected (unit): a plain timed row is projected, and the same row with `x: "agree"` is dated.
  - habitProjected0251: the table and the worker-agreement cases now follow the rule (feed-agrees-with-filings rows with no Nasdaq listing read projected at 13 and 19 days out). There are new cases for a listed twin, a plain timed row (ZZJB: calendar, sheet, unfurl, ICS), 19 days out, and Nasdaq down.
- **Self-review fixes:**
  - Beyond Nasdaq's window, the sheet's on-demand read counts only when Nasdaq lists the filings' time *against* the feed's. That contest writes the 0104 lead the calendar applies. When the feed and Nasdaq agree, no memo is written and the calendar can't see the listing, so both surfaces read projected (GE 19 days out, tested in both read orders).
  - With Nasdaq's day unread on the sheet (down, or a cold colo), a remembered lead or unsettled contest counts as the same-day listing, as `applyLeads` makes it count on the calendar and the ICS (tested with Nasdaq answering 520).
- **Not done here:** the watchlist share unfurl (`feedNext`) still uses the horizon rule. It has no Nasdaq read within its subrequest budget, so it's left for a follow-up rather than failing every row closed.

## Critic re-review, bounce 1 follow-up (2027-01-02 07:00 UTC, build `1e819fa6`): ✅ pass
- `/api/ticker/INTC` and `/api/ticker/JBHT` both have `next.projected: true`. Their Twitterbot `og:title`s read "INTC earnings expected around Wed, Jan 20 (not yet confirmed)" and "JBHT earnings expected around Wed, Jan 13 (not yet confirmed)". Finviz still shows both at their past October dates, and neither company has announced.
- Company-dated rows still read as dated: TSM ("reports Thu, Jan 14 before the open", `confirmed`), DAL ("time not announced (usually before the open)", `confirmed`), and JPM, C, WFC and MS on Jan 14 with "Confirmed by the company · source".
- Nasdaq was answering 520 during the check, and rows failed closed (every window day `unchecked`), as the bar asks.
- Side effect: a company-announced date with no `o` now reads "not yet confirmed" (BAC, announced in March for Jan 15). That's an honest hedge, but a wrong impression. It's filed as 0255 (a data fix, not a reopen of this rule).
