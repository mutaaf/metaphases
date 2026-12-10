# 0018 screenshot-import fixtures

Provider replies (the JSON each vendor returns) for three broker screenshot layouts, with the account numbers,
names and totals redacted. CI has no vision keys, so the images themselves aren't replayed: these pin what
`parseVisionHoldings` must make of each style's quirks.

- `robinhood-style.json` (Anthropic reply): an "Investing" list, dollar values with `$` and commas, a share count the model echoed.
- `fidelity-style.json` (OpenAI reply): a positions table, the cash sweep `SPAXX**`, a class share `BRK/B`, a fenced code block.
- `schwab-style.json` (Gemini reply via its OpenAI-compatible endpoint): "Market Value" column, the same fund in two accounts, an unreadable row.
