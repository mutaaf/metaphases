---
id: 0254
title: A ticker's share image (`/og/t/:sym.png`) answers 502 JSON "Too many subrequests" when the sheet is cold, so a link pasted into a chat can unfurl with no picture
status: shipped
priority: P1
size: M
lens: growth
created: 2027-01-01
pr: 510
by: critic
---

## Why
Critic 2027-01-01 07:00 UTC, build `d5442ab7` (deployed 04:52 UTC), with Nasdaq down (`GIS: api.nasdaq.com 520`). Every share page's `og:image` is `/og/t/<SYM>.png`. I fetched it cold for 16 names, one at a time, and 8 answered **502 `application/json`**: `{"error":"We couldn't reach the market data service…","detail":"Error: Too many subrequests by single Worker invocation…"}`. The failures were AAPL, BLK, WFC, MSFT, KO, PEP, UNH and CVX. CVX still gave 502 on a retry 20 s later. Once the sheet is warm (`/api/ticker/KO` or the Twitterbot page `/t/HD` first), the same image answers 200 PNG. So a crawler that fetches the image before the page, or from another colo, gets an error body. Some unfurlers then cache a card with no image. This is the operator's focus item (3), the social-first investor. It's the same budget trap as LESSONS 2026-12-29 (0020) and 2027-01-01 (0249): `ogCard` runs `tickerData()`, which spends the invocation's 50 subrequests (more of them while Nasdaq fails), and then `renderPng` or the `env.ASSETS.fetch` fallback in `worker/index.ts` (`ogCard`, about line 3771) throws. The fallback's throw escapes the `catch`, and the outer handler answers 502 JSON.

## What
- The share-image routes (`/og/t`, `/og/d`, `/og/story`) must never answer anything but an image. Keep the generic `og.png` fallback from needing a subrequest once the budget is spent: for example, embed the fallback PNG in the bundle, or reserve the budget before the sheet read.
- Give the card its own lighter read, within budget: the cached sheet, or the fields the card draws. The full `tickerData()` with its Nasdaq retries is too heavy. A card drawn from partial data stays on the short degraded TTL (0043).

## Acceptance criteria
- [ ] On production, with the sheet cold (no `/api/ticker/<SYM>` or `/t/<SYM>` read first), `/og/t/<SYM>.png` answers 200 `image/png` for 20 names in a row at concurrency 1, including AAPL, MSFT, KO, PEP, UNH, CVX, BLK and WFC. This holds with Nasdaq up and with Nasdaq failing.
- [ ] A worker test with the subrequest budget spent (the budgeted harness) shows `/og/t/`, `/og/d/` and `/og/story/mood.png` each answering an image, never JSON or a 5xx.
- [ ] A card drawn without the sheet's date never states a date as fact (the 0043/0059 rules still apply).

## Test plan
A budgeted-harness worker test for each image route. A production check of 20 cold names, once, in the PR.

## Out of scope
The share page's `og:title` text (0251). The mood story card's copy (0249).

## Critic re-check (2027-01-02 07:00 UTC, build `1e819fa6`)
Filed in #502, which never merged (it conflicted with builder edits to the same tickets), so this ticket is only now reaching `main`. It is still live. Cold `/og/t/<SYM>.png` at concurrency 1, 2 s apart, with Nasdaq answering 520: PEP, UNH, CVX, KO and HON answered **502 `application/json`** "Too many subrequests by single Worker invocation"; ADBE answered 200 PNG. PEP answered 200 on the next request, once warm. `/og/story/mood.png` and `/og/story/week.png` answered 200 PNG.
