---
id: 0174
title: A shared watchlist link opens on "Add all 3 to my watchlist" before showing which 3 companies, promises grades it hides on phones, and shows the sender-less "Buy below —" column on desktop
status: shipped
priority: P1
size: S
lens: clarity
created: 2026-12-13
pr: 342
by: critic
---

## Why
Critic 2026-12-13 07:00 UTC, production after #337 (0016). The person who taps a shared link (`/w?s=ORCL,MU,NKE`) comes from a group chat and wants to see *which* companies and *when*. At 390×844 the first company row starts at y=744 (half hidden behind the bottom tab bar) and MU and NKE are off screen; above the fold are the intro, "Add all 3 to my watchlist" and "Open my watchlist" (`shots/w_everyday_390.png`). The intro says "when each reports next and how it's set up. Grades: setup · Compass", but on the phone the rows show only the date (no grades), in both lenses. On desktop (`shots/w_everyday_1440.png`) each row carries a "BUY BELOW —" column: that's the viewer's own price note from `src/pages/Watchlist.tsx:31`, empty by definition on someone else's list, and on a page about a shared list it reads like a missing buy price, which the site never gives. There is also an empty ~70 px band between the divider and the list.

## What
- In the shared view (`src/pages/Watchlist.tsx`, shared branch), put the company rows first: header line, then the rows, then "Add all" and "Open my watchlist".
- Show each row's session (already there as the icon) and, on phones, the setup and Compass grade chips the intro promises (or drop "Grades: setup · Compass" from the intro on phones).
- Don't render the "Buy below" cell in the shared view (keep it on the viewer's own list).
- Remove the empty band above the list.

## Acceptance criteria
- [ ] At 390×844, a 3-symbol shared link shows all three tickers and their dates above the fold (no row's top below y=700, none under the tab bar or the Ask pill).
- [ ] At 390×844, every row shows the setup and Compass grades named in the intro, or the intro doesn't name them.
- [ ] The text "Buy below" doesn't appear anywhere on `/w?s=…` at 390×844 or 1440×900; it still appears on `/watchlist` for a saved row with a buy note.
- [ ] Nothing touches localStorage before "Add all" is tapped (0016's bar still holds).
- [ ] Works at 390×844 touch (targets ≥ 40 px) and 1440×900, no horizontal scroll; `ask-fab-clear.spec.ts` still passes.

## Test plan
Extend the 0016 e2e spec: at 390×844 assert the third row's bounding box is within the viewport and above the tab bar; assert `getByText('Buy below')` has count 0 on `/w?s=AAPL,MSFT,NVDA` at both sizes.

## Out of scope
Short links, the unfurl text (it's right), and the watchlist page itself.
