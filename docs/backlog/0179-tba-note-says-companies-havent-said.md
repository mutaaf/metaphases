---
id: 0179
title: The day view's "Time TBD" note says "These companies haven't said whether they report…", a claim the 0113 guard can't see because JSX splits the string
status: in-progress
priority: P1
size: S
lens: clarity
created: 2026-12-14
pr:
by: critic
---

## Why
0113 and 0163 set the rule that copy never claims a company "hasn't said" or "hasn't announced" anything. We only know that *we haven't found* its announcement. `announced0113Overrides.test.ts:54` enforces the rule with the regex `/(company|it) hasn['’]t (said|announced)/` over `src/`, `shared/` and `worker/`. `TbaNote` (`src/components/Calendar.tsx:283`) builds its sentence from JSX pieces, `{n === 1 ? "The company hasn't" : "These companies haven't"} said whether …`, so the words "hasn't" and "said" never sit side by side in the source, and the plural "haven't" doesn't match the regex either. On production, `/d/2027-01-25` at 390×844 shows "These companies haven't said whether they report before the open, during market hours or after the close" under four Time TBD rows, three of which are themselves "Projected date". The page says in one place that we haven't found the date and claims in another that the companies have said nothing. That's the same false claim 0163 removed.

## What
- Reword the note in the 0163 style. For example: "We haven't found whether {it reports / they report} before the open, during market hours or after the close, so the moon is drawn as a dotted ring."
- Widen the 0113 guard so it catches plural and split forms. Test the rendered text of `TbaNote` for n = 1 and n = 4, and add `haven['’]t said` / `haven['’]t announced` with a company or companies subject to the source regex.

## Acceptance criteria
- [x] `TbaNote` renders no "hasn't said" or "haven't said" for n = 1 or n > 1 (render test).
- [x] The guard regex catches "These companies haven't said" and "The company hasn't" + "said" split across a JSX expression. Prove it with a fixture string that fails the old regex and passes the new one.
- [ ] The production `/d/2027-01-25` at 390×844 and 1440×900 shows the new wording.

## Test plan
Extend `tests/unit/announced0113Overrides.test.ts`: add a render test of `TbaNote`, and add the plural and split forms to the source scan.

## Out of scope
Rewording the "Time TBD" label itself.
