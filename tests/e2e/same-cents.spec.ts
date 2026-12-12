import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0165: GameStop's sheet read "EPS $0.30 · EXPECTED $0.30 · Beat by 1%" in green (the feed's bar was $0.298). Two
// figures that print as the same cents are in line: the card, its colour and the history row's colour agree.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const gme = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"GME"'));
  const [a, b, c, d] = body.history;
  body.history = [
    { ...a, date: "2026-10-28", epsE: 0.298, epsA: 0.3, surprisePct: 0.6711 },
    { ...b, date: "2026-07-29", epsE: 0.0827, epsA: 0.08, surprisePct: -3.2648 },
    { ...c, date: "2026-04-29", epsE: 1.1296, epsA: 1.18, surprisePct: 4.4618 },
    { ...d, date: "2026-01-28", epsE: 0.62, epsA: 0.58, surprisePct: -6.4516 },
  ];
  body.beatRate = { beats: 1, total: 4, inLine: 2 };
  body.justReported = { date: "2026-10-28", session: "amc", quarter: 3, year: 2026, epsE: 0.298, epsA: 0.3, currency: "USD" };
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: $0.30 against $0.30 is in line on the card and in the history`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/GME", gme);
    await page.goto("./t/GME");
    const res = page.getByTestId("jr-result");
    await expect(res).toHaveText("In line with the estimate");
    await expect(res).not.toHaveClass(/\b(pos|neg)\b/);
    await expect(page.getByTestId("jr-eps")).toHaveText("$0.30");
    const card = page.locator("section.card", { hasText: "How it's reacted" });
    const tones = await card.locator("td[data-tone]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tone")));
    expect(tones).toEqual(["inline", "inline", "beat", "miss"]);
    await expect(card.locator("td[data-tone=inline].pos, td[data-tone=inline].neg")).toHaveCount(0);
    await page.locator(".just-reported").screenshot({ path: `test-results/0165-card-${w}.png` });
    await card.screenshot({ path: `test-results/0165-history-${w}.png` });
  });
}
