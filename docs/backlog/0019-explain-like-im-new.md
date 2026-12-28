---
id: 0019
title: "Explain like I'm new" on every number and term
status: shipped
priority: P2
size: M
lens: clarity
created: 2026-11-01
pr: 464
by: operator
---

## Why
The glossary covers terms, but she meets numbers in context: "±4.8%", "B+", "EPS $2.53". One tap should explain *that* number for *that* company in a sentence, without opening a chat.

## What
- A small "?" affordance next to key numbers in the ticker sheet, Today cards and Hype Check cards (Everyday lens only) that opens a popover: first the deterministic explanation (from `shared/plain.ts` + glossary), then optionally "Explain more" → free-brain AI with the number and its context.
- Cache AI explanations per symbol+field per day in localStorage.

## Acceptance criteria
- [ ] Deterministic text appears instantly with no network
- [ ] AI only on explicit tap
- [ ] Keyboard and screen-reader accessible; works at 390×844

## Test plan
Unit tests for the deterministic explanations; Playwright for the popover.

## Out of scope
Changing the Trader lens.

## Shipped (2026-12-28)
- `shared/explain.ts` (pure, unit-tested in `tests/unit/explain0019.test.ts`): EPS estimate, revenue estimate, typical move (with the swing on $1,000) and the Compass quality grade, with honest "we don't have it" states and no advice.
- Everyday lens only: a "?" beside the sheet's three next-report numbers and its Compass grade, and beside Hype Check's grade and swing. The panel opens full-width under the row (no popover overflow at 390px), takes focus, and closes with ✕ or Escape (the sheet stays open; `data-esc-local` in `useDialog`), handing focus back to the "?".
- "Explain more with AI" is a lazy chunk (`ExplainMore`), written only on that tap with the free brain unless the reader set their own key, task `ask` against the sheet's own facts, cached per symbol + field per day.
- Not done here: Today's 9:16 story cards. They're share images first, and a "?" on them needs its own design pass. Re-file if wanted.
