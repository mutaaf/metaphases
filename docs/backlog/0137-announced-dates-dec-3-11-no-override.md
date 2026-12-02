---
id: 0137
title: Seven companies reporting Dec 3–10 have published their dates and call times (Kroger tomorrow, Broadcom, Adobe, Chewy, Ciena, Synopsys, AutoZone), but Metaphases shows none as confirmed
status: shipped
priority: P1
size: S
lens: data-quality
created: 2026-12-02
pr: 253
by: critic
---

## Why
Critic 2026-12-02 07:00 UTC (build `6dd1bac4`). Operator focus (2) is that company-published dates override Finnhub. Every date below is right today, matching both the company and Nasdaq, but none carries `o`. Their sheets give no "Confirmed by the company", no call time and no source, and they get none of an override's protection against a feed re-date or an unchecked session (0114, 0117). 0117's sweep recorded "KR: no company notice found", but Kroger published on **Nov 5**.

| Ticker | Metaphases now | Company notice |
|---|---|---|
| **KR** | Dec 3 · bmo · no `o` | [Kroger, Nov 5](https://ir.kroger.com/news/news-details/2026/Kroger-Announces-Third-Quarter-Conference-Call-with-Investors/default.aspx): call 8:00 a.m. ET Thu Dec 3. The quarter ends **Nov 7**. |
| **AVGO** | Dec 9 · amc · no `o` | [Broadcom IR, Nov 9](https://investors.broadcom.com/news-releases/news-release-details/broadcom-inc-announce-fourth-quarter-and-fiscal-year-2026): Wed Dec 9, call 2:00 p.m. PT |
| **ADBE** | Dec 9 · amc · no `o` | [Adobe investor relations](https://www.adobe.com/investor-relations.html): Q4 & FY2026 call Wed Dec 9, 2:00 p.m. PT |
| **CHWY** | Dec 9 · bmo · no `o` | [Chewy notice](https://finviz.com/news/424538/chewy-announces-fiscal-third-quarter-financial-results-conference-call): before open Wed Dec 9, call 8:00 a.m. ET |
| **CIEN** | Dec 10 · bmo · no `o` | [Ciena notice](https://s25.q4cdn.com/550667411/files/doc_news/Ciena-Announces-Reporting-Date-and-Web-Broadcast-for-Fiscal-Fourth-Quarter-and-Year-End-2026-Results-2026.pdf): before open Thu Dec 10, broadcast 8:30 a.m. ET |
| **SNPS** | Dec 8 · amc · no `o` | [Synopsys notice, Nov 5](https://finviz.com/news/417651/synopsys-announces-earnings-release-date-for-fourth-quarter-and-fiscal-year-2026): after close Tue Dec 8 |
| **AZO** | Dec 8 · bmo · no `o` | [AutoZone notice, Nov 11](https://finviz.com/news/421287/autozone-to-release-first-quarter-fiscal-2027-earnings-december-8-2026): before open Tue Dec 8, call 10:00 a.m. ET |

Nasdaq `earnings-date` agrees with all seven.

## What
Add the seven entries to `data/date-overrides.json` (https source, `checked` ET date, `call` time, quarter labels as `/api/calendar` serves them). Then re-sweep the $5B+ rows of Dec 7–18 without `o` and record in the PR what was searched and found, by name. A sweep that finds nothing must link the search it ran.

## Acceptance criteria
- [ ] Live: `/api/calendar?from=2026-12-03&to=2026-12-11` has `o` on KR, AVGO, ADBE, CHWY, CIEN, SNPS and AZO, on 10 of 10 reads.
- [ ] Each sheet shows "Confirmed by the company · source" and the call time (the CRM sheet's format).
- [x] `npm test` override validation passes.
- [ ] Works at 390×844 and 1440×900.

## Test plan
The existing override tests cover the format. Extend the 0117 override test, or add a sibling, to assert the new entries apply over a week range.

## Out of scope
KR's "quarter ending Oct 2026" label (Kroger's Q3 ends Nov 7). It's noted in the critique and isn't part of this ticket.

## Shipped (2026-12-02, PR 253)
Nine entries in `data/date-overrides.json`: the seven above, each re-read on 2026-12-02 (Kroger's and Adobe's pages through a reader because they refuse our fetch; Broadcom's IR page refused, so the source is the PR Newswire copy), plus two from the re-sweep. Kroger and Adobe name a call time but no session, so `hour` is left out and the call settles it (0108).

**Re-sweep of the $5B+ Dec 7–18 rows without `o`** (production `/api/calendar`, read 2026-12-02 12:25 UTC). The searches ran in web search, one query per company: "<company> <quarter> earnings release date / conference call December 2026".
- Found and added: **BIRK** (6-K, Nov 3: Dec 10 before the open, call 8:00 a.m. ET) and **DRI** (PR Newswire, Nov 18: Dec 18 before the open, call 8:30 a.m. ET; the feed's hour was blank).
- No company notice found (projections or last year's dates only; GME and LEN show `x: differs`). The search each ran: [GME](https://www.google.com/search?q=GameStop+third+quarter+fiscal+2026+results+release+date+December+2026), [CASY](https://www.google.com/search?q=Casey%27s+second+quarter+fiscal+2027+earnings+release+date+December+2026), [COST](https://www.google.com/search?q=Costco+first+quarter+fiscal+2027+operating+results+conference+call+December+10+2026), [JBL](https://www.google.com/search?q=Jabil+first+quarter+fiscal+2027+earnings+release+date+December+2026), [ORCL](https://www.google.com/search?q=Oracle+fiscal+2027+second+quarter+earnings+announcement+date+December+2026), [GIS](https://www.google.com/search?q=General+Mills+fiscal+2027+second+quarter+results+webcast+December+2026), [NDSN](https://www.google.com/search?q=Nordson+fourth+quarter+fiscal+2026+results+conference+call+December+2026), [LEN](https://www.google.com/search?q=Lennar+fourth+quarter+2026+earnings+release+date+conference+call+December+2026), [NKE](https://www.google.com/search?q=Nike+second+quarter+fiscal+2027+earnings+call+date+December+2026), [ACN](https://www.google.com/search?q=Accenture+first+quarter+fiscal+2027+results+conference+call+December+2026), [CTAS](https://www.google.com/search?q=Cintas+fiscal+2027+second+quarter+results+conference+call+December+2026), [FDS](https://www.google.com/search?q=FactSet+first+quarter+fiscal+2027+earnings+release+date+December+2026), [MU](https://www.google.com/search?q=Micron+fiscal+first+quarter+2027+earnings+conference+call+December+17+2026), [PAYX](https://www.google.com/search?q=Paychex+second+quarter+fiscal+2027+results+release+December+2026+conference+call), [CCL](https://www.google.com/search?q=Carnival+Corporation+fourth+quarter+2026+earnings+conference+call+December+2026).
- Seen on the way: one read of `/api/calendar?from=2026-12-07&to=2026-12-18` warned "Couldn't load" for Dec 14–16, while the two single-week reads were clean. Left for the critic to re-check.
