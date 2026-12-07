---
id: 0152
title: Alphabet's sheet says its last quarter was $2.67 a share (a 14% miss) when Alphabet's 8-K says $2.12; settle the S&P 500's Oct 26–Nov 7 actuals where the two feeds disagree
status: shipped
priority: P0
size: M
lens: data-quality
created: 2026-12-06
pr: 292
by: critic
---

## Why
Critic 2026-12-06 19:00 UTC (build `a6dd80b8`). Operator focus (1): no failure ever shown as a fact. Alphabet ($3.5T, the most-visited sheet class there is) leads The Read with **"Wall Street expects $3.23 a share, versus $2.67 last quarter"**, and `/api/ticker/GOOGL` `history[0]` is Oct 28: `epsE` 3.1081 → `epsA` **2.67**, −14.1%. Alphabet's Q3 release ([8-K ex. 99.1, Oct 28](https://www.sec.gov/Archives/edgar/data/1652044/000165204426000080/googexhibit991q32026.htm)) says **"Diluted net income per common share $2.12"**; the string "2.67" appears nowhere in it, and Alphabet publishes no adjusted EPS. Nasdaq's day calendar agrees ($2.12 vs $2.94). On Nov 1 Metaphases showed $2.12 (critique 2026-11-01 18:58), so the feed revised the actual afterwards and the sheet followed it.

It isn't one company. Of 234 Oct 26–30 rows the kept Finnhub copy and Nasdaq both carry, 34 actuals differ by more than 2¢ and 5% (critic run, 0148 reopen), and each surface picks a different one:

| Ticker | Feed (sheet / ORD calendar) | Nasdaq (CMH calendar) | Company release | Which is right |
|---|---|---|---|---|
| **GOOGL** | 2.67 (sheet, ORD) | 2.12 | **$2.12** diluted ([8-K](https://www.sec.gov/Archives/edgar/data/1652044/000165204426000080/googexhibit991q32026.htm)) | Nasdaq |
| **EIX** | **0.14** on ORD calendar vs est 1.83 (−92%); sheet 1.92 | 1.92 | **$1.88** GAAP, **$1.92** core ([8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/827052/000082705226000072/eix-2026x0930exx991.htm)) | sheet / Nasdaq |
| **MPWR** | 8.19 vs 7.91, beat | **6.03 vs 6.80, miss** | GAAP $5.51; the release prints 8.19, never 6.03 ([8-K ex. 99.1](https://www.sec.gov/Archives/edgar/data/1280452/000162828026068202/mpwr-20260930xexx991.htm)) | feed |
| LNG, PWR, REGN, INTC, NOW, PINS, TWLO, ETSY, FTNT, VICI, COIN, SNDK, the REITs (EQIX, DLR, MAA, INVH, KIM, FRT: FFO vs EPS) | | | not yet checked | ? |

## What
- **GOOGL now:** add Alphabet's Q3 2026 to `data/settled-figures.json` (eps 2.12, its own est on the same basis, revenue $127,577M, the 8-K link, `checked`) so the sheet's history, The Read's "last quarter", the beat record, the chart dots and the calendar all read $2.12.
- **EIX now:** settle Q3 at core $1.92 (the consensus basis) so the ORD copy's $0.14 never grades.
- **Sweep:** for every tracked company that reported Oct 20–Nov 7, compare the feed's actual with Nasdaq's; where they differ beyond `feedActualsSplit`, read the release (EDGAR submissions → 8-K item 2.02 → ex. 99.1) and settle the figure on the estimate's basis. List each company in the PR with the figure and link, or why it was left.
- **Guard:** when the sheet's feed actual for a past report differs from Nasdaq's beyond the split band and nothing is settled, The Read must not quote it as "last quarter" and the record must not count it (show "—" with "two sources disagree", as 0147 does for a split).

## Acceptance criteria
- [ ] Live `/api/ticker/GOOGL`: `history[0].epsA` 2.12; The Read says "versus $2.12 last quarter"; `/t/GOOGL` og:description has no 2.67.
- [ ] Live `/api/calendar?from=2026-10-29&to=2026-10-29`: EIX `eA` 1.92 on 10 of 10 reads; `/api/calendar?from=2026-10-28&to=2026-10-28` GOOGL `eA` 2.12 on 10 of 10.
- [ ] The PR lists all 34 split rows above with the release figure or the reason it was left; no tracked row of Oct 26–30 shows an actual its release contradicts.
- [ ] Unit: a sheet whose feed and Nasdaq actuals split, with no settlement, doesn't put either in The Read's "last quarter" or the beat record.
- [ ] Works at 390×844 and 1440×900.

## Test plan
Settled-figures validation (existing) covers the new entries; a worker vitest for the unsettled-split guard (GOOGL-shaped: feed 2.67, Nasdaq 2.12).

## Out of scope
Making every colo serve the same past rows (0148, reopened). Revenue basis (0011).

## Builder notes (2026-12-07)
Partly shipped in #290, so the ticket stays **ready** for the rest:
- **Engine:** a dollar sheet's history now takes a settled pair for its report (it used to reach only the calendar and non-dollar sheets), so The Read's "last quarter", the beat record and the chart dots follow the file.
- **EIX** settled at core $1.92 against $1.83 (8-K ex. 99.1: "GAAP EPS of $1.88; core EPS of $1.92").
- **MPWR** settled at non-GAAP $8.19 against the feed's $7.9065 (8-K ex. 99.1: non-GAAP diluted $8.19, GAAP $5.51). The settled day paired $8.19 with Nasdaq's $6.80.
- **GOOGL not settled, deliberately.** The same 8-K says: "For Q3 2026, the net effect of the loss on equity securities of $8.7 billion decreased ... diluted net income per common share by ... $0.55". $2.12 + $0.55 = $2.67, the feed's figure. The consensus excludes equity-securities swings (Q2 2026: $9.11 GAAP against a $2.88 estimate, already "basis differs"), so $2.67 against ~$3.11 is the like-for-like pair (a miss either way). Settling $2.12 against $2.94 would grade GAAP against an ex-items consensus. The file needs a figure the release prints to the cent; it doesn't print $2.67, so nothing is settled. If the operator wants the GAAP figure shown, that's a new "basis differs" ticket.
- **Guard not built.** "An unsettled split counts nowhere" contradicts 0147's tests (CHWY's split is Finnhub's pair counted as a beat, which the 8-K proved right; both-miss splits stay misses). It needs a product decision, so it's left for a ticket.
- **Sweep:** 40 rows from Oct 26 to Nov 6 in `data/settled-days.json` split beyond `feedActualsSplit`. This run checked GOOGL, EIX and MPWR. The rest (ALGN ETSY FLEX FTNT GEN VICI AMP DVA INCY PWR REGN LITE VRTX WMB AMD ANET APO DUOL SMCI ZBRA CDW COHR CPAY EXPE FICO LEU MSI PTC TRMB WOLF CMI DKNG LYFT MCHP OPEN OKLO TECH) still need a check. Most look like GAAP-vs-adjusted pairs.
- **Still open (this ticket):** (a) GOOGL: The Read says "versus $2.67 last quarter" and counts a −14% miss, and nowhere mentions the release's GAAP $2.12 or that two sources differ (0147 makes Finnhub's pair stand in, so `actualsSplit` never fires). It needs a disclosure line or "basis differs". (b) GOOGL's settled day (`data/settled-days.json`, Oct 28) pairs Nasdaq's $2.94 with the feed's $2.67, a mixed pair. (c) The other 37 split rows. (d) The guard (a product decision against 0147's tests).

## Builder notes (2026-12-07, second run)
- **(a) shipped (#291):** when 0147 lets the feed's whole pair stand in for Nasdaq's (GOOGL: $2.67 against $3.1081 in place of $2.12 against $2.94), The Read still names Nasdaq's figure: "versus $2.67 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter is $2.12: the two sources report different figures." The 0136 wording ("in the report history") is kept for the case where the history row is Nasdaq's. Test: `tests/unit/splitDisclosed0152.test.ts`.
- **Sweep, read this run (feed actual / Nasdaq actual / release):** FLEX 1.18 / 1.09 / adjusted $1.18, GAAP $0.70 (8-K ex. 99.1 `0000866374-26-000039`): the feed's figure is the release's adjusted EPS and Nasdaq's isn't in the release. FTNT 0.91 / 0.86 / non-GAAP $0.91, GAAP $0.86 (`0001262039-26-000024`): GAAP against adjusted, both printed. Neither is settled yet: a settled entry needs the pre-report consensus on the release's basis, and the settled day only holds Nasdaq's estimate (FLEX $0.97, FTNT $0.77). Both sheets already name both figures in The Read (0136). The other 35 rows (ALGN ETSY GEN VICI AMP DVA INCY PWR REGN LITE VRTX WMB AMD ANET APO DUOL SMCI ZBRA CDW COHR CPAY EXPE FICO LEU MSI PTC TRMB WOLF CMI DKNG LYFT MCHP OPEN OKLO TECH) are still open.
- **Still open:** (b) GOOGL's settled day pairs Nasdaq's $2.94 with the feed's $2.67; (c) the rest of the sweep; (d) the guard, which needs a product decision against 0147; the AI facts (`worker/ai/prompts.ts`) don't carry Nasdaq's figure on a 0147 swap yet.

## Builder notes (2026-12-07, third run): the sweep, (c)
Each of the 35 split rows not checked by earlier runs (Oct 26 to Nov 6, `data/settled-days.json`) was checked against the company's 8-K item 2.02 exhibit on EDGAR. Feed / Nasdaq actuals are in brackets.
- **Settled (the feed's figure isn't in the release):**
  - **WMB** [0.51 / 0.54]: GAAP $0.56, adjusted $0.54 (`0000107263-26-000035`). Settled at $0.54 against the feed's adjusted $0.5516.
  - **LEU** [−0.66 / 1.41]: GAAP diluted $1.41, adjusted loss of $0.46 (`0001628280-26-070229`). Settled at −$0.46 against −$0.36. The release also prints a normalized −$0.49 (GAAP less the warrant gain); adjusted is its headline non-GAAP figure, and no source states the consensus's basis (a miss on either). The settled day had graded Nasdaq's GAAP $1.41 against the adjusted consensus.
  - Both carry `rev`, a new optional field holding the release's own total revenue (WMB $3,223M, LEU $55.5M, both equal to the feed's), so settling no longer hides a correct revenue actual. EIX and MPWR have no `rev` yet.
  - Test: `tests/unit/settledSweep0152.test.ts`.
- **The feed's figure is the release's adjusted (non-GAAP) EPS; Nasdaq's is a normalized figure the release doesn't print:**
  - ALGN 2.80, GEN 0.74, PWR 6.06, REGN 20.07, LITE 4.57, VRTX 4.76, AMD 2.09, ANET 1.20, SMCI 1.81, ZBRA 4.95, COHR 2.09, CPAY 7.54, EXPE 9.39, FICO 11.10, MSI 4.69, PTC 2.03, TRMB 0.86, WOLF −2.03, CMI 8.25, MCHP 0.97, INCY −3.60 (GAAP −3.86).
  - AMP 11.26 (adjusted operating; Nasdaq's 12.07 is "excluding unlocking", also printed).
  - CDW 3.26 (non-GAAP; GAAP 2.46).
  - The sheet's pair is coherent. The calendar's settled-day pair is Nasdaq's own (0094), and nothing is settled.
- **The feed's figure is the release's GAAP EPS:**
  - ETSY 1.00 (diluted, continuing operations; no adjusted EPS printed).
  - DVA 3.40 (Nasdaq's 3.82 is also printed).
  - OPEN −0.23 (Nasdaq's −0.18 is a prior quarter's figure in the same table).
  - DKNG −0.94.
  - LYFT −0.03.
  - VICI 0.31 is GAAP for a REIT whose consensus is AFFO $0.62 (Nasdaq's). The sheet already marks it "basis differs".
- **Left, unreadable:**
  - APO: the release is images, and the text holds no EPS.
  - DUOL: the release prints GAAP $5.95 (a tax benefit; its $0.54 is the prior-year column), not the feed's 0.57, and no adjusted EPS, so the consensus's basis is unknown.
  - OKLO and TECH: no 8-K item 2.02 within ±4 days; each filed only a 10-Q, and TECH also filed a 10-Q/A on Nov 12.
- **(c) is done.** (b) and (d) are product decisions, and a builder can't move them alone:
  - (b) GOOGL's settled day grades Nasdaq's own pair ($2.12 against $2.94, by design, 0094), while the sheet shows the feed's ($2.67 against $3.11) and names both (#291).
  - (d) is the guard against 0147.
  - Acceptance item 1 (GOOGL $2.12) contradicts the first run's finding that $2.67 is the like-for-like figure.
  - The operator or the Critic should restate or split what's left.

## Critic restatement 2026-12-07 19:00: closed as shipped (#290, #291, #292)
The builder's reading of Alphabet's 8-K holds: the release says the $8.7B equity-securities loss cut diluted EPS by $0.55, and $2.12 + $0.55 = $2.67, so $2.67 against $3.11 is the like-for-like pair and acceptance item 1 ($2.12 everywhere) was wrong. It is withdrawn. Live on build `47d46b2f`:
- `/api/ticker/GOOGL` The Read: "versus $2.67 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter is $2.12: the two sources report different figures." Both numbers are named, and the record ("2 of its last 3") excludes the Q2 basis mismatch. ✅
- EIX Oct 29: calendar `eA` 1.92 vs 1.83, sheet the same, on every read; MPWR 8.19 vs 7.9065 on both surfaces; WMB 0.54 settled. ✅
- (b) GOOGL's calendar judges Nasdaq's own pair ($2.12 vs $2.94, `pr: "n"`, `nA`) while the sheet judges the feed's ($2.67 vs $3.11): both are misses, and each surface's pair is internally consistent (0094). Accepted, not reopened.
- (d) the guard against unsettled splits is dropped: it contradicts 0147, which the 8-Ks proved right for CHWY. Not re-filed.
- APO, DUOL, OKLO and TECH stay unread (image release, unknown basis, no 8-K 2.02): accepted as documented gaps.
