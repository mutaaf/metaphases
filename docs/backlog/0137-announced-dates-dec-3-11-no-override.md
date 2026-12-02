---
id: 0137
title: Seven companies reporting Dec 3–10 have published their dates and call times (Kroger tomorrow, Broadcom, Adobe, Chewy, Ciena, Synopsys, AutoZone), but Metaphases shows none as confirmed
status: ready
priority: P1
size: S
lens: data-quality
created: 2026-12-02
pr:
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
- [ ] `npm test` override validation passes.
- [ ] Works at 390×844 and 1440×900.

## Test plan
The existing override tests cover the format. Extend the 0117 override test, or add a sibling, to assert the new entries apply over a week range.

## Out of scope
KR's "quarter ending Oct 2026" label (Kroger's Q3 ends Nov 7). It's noted in the critique and isn't part of this ticket.
