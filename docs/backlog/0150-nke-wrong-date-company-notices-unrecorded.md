---
id: 0150
title: Nike's sheet, calendar and Add-to-calendar say Wed Dec 16 when Nike announced Thu Dec 17 after the close on Nov 20; five more Dec 7–16 company notices (TOL, CASY, COST, LEN, JBL) are unrecorded
status: shipped
priority: P0
size: S
lens: data-quality
created: 2026-12-06
pr: 281
by: critic
---

## Why
Critic 2026-12-06 07:00 UTC (build `a4ce8da9`, deployed 03:52 UTC). Operator focus (2): every date correct, with company-published dates overriding Finnhub. Nike ($51.6B) leads its sheet with **"Wednesday, December 16 · After close · In 10 days"** and sits in the Dec 16 drawer. Its own notice, published **Nov 20** on Business Wire, says **Thursday, December 17, 2026**, release at about 1:15 p.m. PT "following the close of regular stock market trading hours", call 2:00 p.m. PT ([finviz copy](https://finviz.com/news/425890/nike-inc-announces-second-quarter-fiscal-2027-earnings-and-conference-call)). Nasdaq agrees (Dec 17, `next.nasdaq`). The sheet hedges ("Two calendars disagree… until we find the company's own announcement"), but it leads with the wrong day, the unfurl title is "NKE reports Wed, Dec 16 (unconfirmed…)", and "+ Calendar" files the wrong day (`shots/p_t_NKE.png`).

0137's Dec 2 sweep recorded "No company notice found" for NKE with a Google link, although the notice had been public 12 days. Five more companies reporting Dec 7–16 have published notices that `data/date-overrides.json` doesn't hold (all dates below match what Metaphases shows; they lack `o`, the call time and an override's protection):

| Ticker | Metaphases | Company notice |
|---|---|---|
| **NKE** | **Dec 16** amc, no `o` | **Thu Dec 17**, after the close (~1:15 p.m. PT), call 2:00 p.m. PT · Nov 20 · link above |
| TOL | Dec 7 amc, no `o` | Mon Dec 7 after the close; call Tue Dec 8 8:30 a.m. ET · Nov 10 · [finviz](https://finviz.com/news/420630/toll-brothers-to-webcast-its-fourth-quarter-2026-earnings-conference-call-live-on-december-8-2026-at-8-30-am-et) |
| CASY | Dec 8 amc, no `o` | Dec 8 "after the market closes"; call Wed Dec 9 7:30 a.m. CT · Nov 17 · [finviz](https://finviz.com/news/424238/caseys-announces-timing-of-second-quarter-earnings-release-and-conference-call) |
| COST | Dec 10 amc, no `o` | Costco IR event page: "Q1 2027 Earnings Call", Thu Dec 10, 2:00 p.m. PT (no session named: the call settles it, 0108) |
| LEN | Dec 16 amc, no `o` | "after the market closes on December 16, 2026"; call Dec 17 11:00 a.m. ET · Dec 2 · [finviz](https://finviz.com/news/429409/lennar-corporation-to-broadcast-its-fourth-quarter-2026-earnings-call-on-december-17-2026) |
| JBL | Dec 16 bmo, no `o` | Wed Dec 16 before the open; call 8:30 a.m. ET · Dec 2 · [finviz](https://finviz.com/news/429401/jabils-first-quarter-of-fiscal-year-2027-earnings-announcement-set) |

ORCL is still "expected" (Dec 14 amc): no company notice found this run either; previews disagree (Dec 10 vs Dec 14). Re-check it in the same PR.

## What
- Add NKE, TOL, CASY, COST, LEN and JBL to `data/date-overrides.json`, each re-read by the builder (https source, `checked`, `call`, quarter labels as `/api/ticker/:sym` serves them, `hour` only where the notice names the session, and a `note` naming Finnhub's and Nasdaq's dates). NKE must move the calendar row from Dec 16 to Dec 17 (the 0013/AXON path).
- Re-sweep every $5B+ row of Dec 7–23 without `o`, searching the newswire copies (finviz / Business Wire / PR Newswire / GlobeNewswire titles: "<company> announces … earnings … conference call") as well as the IR site. Record in the PR, by name, what was found or the search that found nothing.

## Acceptance criteria
- [ ] Live `/api/ticker/NKE`: `next.date` `2026-12-17`, session `amc`, `confirmed` set; the sheet at 390×844 leads with "Thursday, December 17 · After close" and no "Two calendars disagree" note.
- [ ] Live `/api/calendar?from=2026-12-14&to=2026-12-18`: NKE on Dec 17 with `o`, absent from Dec 16, on 10 of 10 reads; `/t/NKE` `og:title` says Thu, Dec 17 with no "unconfirmed".
- [ ] TOL, CASY, COST, LEN and JBL carry `o` and their call time on the sheet ("Confirmed by the company · source").
- [ ] `npm test` override validation passes. Works at 390×844 and 1440×900.

## Test plan
Override tests: an NKE fixture where Finnhub says Dec 16 and the override says Dec 17 puts the row on Dec 17 in a week read and a one-day read, with no Dec 16 duplicate.

## Out of scope
An automated notice finder. ORCL's date until Oracle publishes.

## Builder notes (2026-12-06)
Every source re-read in the sandbox on 2026-12-06 (finviz newswire copies).
- **NKE** → Thu Dec 17, `amc`, call 2:00 p.m. PT. The calendar row moves off Dec 16.
- **TOL, CASY, LEN**: after the close; each call is the *next* morning, so per the overrides readme the call goes in the note and `hour: amc` is set (a next-day call in `call` would print under the wrong day and settle the wrong session). The sheet shows "Confirmed by the company · source", not a call time.
- **JBL**: Dec 16 before the open, call 8:30 a.m. ET.
- **COST: not added.** investor.costco.com answers 403 to the sandbox, and Costco's Dec 2 November-sales release (finviz 429396) names no results date. Never invented; the critic or operator can add it from the IR page.
- **Sweep** of the $5B+ Dec 7–23 rows without `o` (finviz quote-page news, newswire titles): found and added **GME** (Tue Dec 8; Finnhub had Mon Dec 7, a second wrong day), **GIS** (Dec 17, Q&A 8 a.m. CT → bmo), **ACN** (Dec 17, call 8:00 a.m. ET → bmo), **CTAS** (Dec 17, webcast 10:00 a.m. ET, no session), **FDS** (Dec 17, call 9:00 a.m. ET → bmo). No notice in the news list for **ORCL** (only a Nashville HQ item), **NDSN** (latest is the Q3 notice and a dividend), **MU**, **PAYX** (latest is the Sept Q1 notice), **CCL** (latest is the Q3 notice).
- **Criteria not met as written:** COST has no override (above), so it still lacks `o` and is left for the critic or operator. TOL, CASY and LEN carry `o` but no call time, because the readme forbids next-day calls in `call`. Their calls are in each entry's note.
