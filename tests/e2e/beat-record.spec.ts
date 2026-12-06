import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0151: Marvell's history reads "in line" on Dec 1 ($1.1133 → $1.11) and Aug 27 ($0.9422 → $0.94), so the record above
// it says 1 beat and 2 in line, never "1/4 beats" beside two neutral rows counted as misses. Each row's colour comes
// from the same rule as its words.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const mrvl = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"MRVL"'));
  const [a, b, c, d] = body.history;
  body.history = [
    { ...a, date: "2026-12-01", epsE: 1.1133, epsA: 1.11, surprisePct: -0.2964 },
    { ...b, date: "2026-08-27", epsE: 0.9422, epsA: 0.94, surprisePct: -0.2335 },
    { ...c, date: "2026-05-27", epsE: 0.8076, epsA: 0.8, surprisePct: -0.941 },
    { ...d, date: "2026-03-05", epsE: 0.62, epsA: 0.66, surprisePct: 6.4516 },
  ];
  body.beatRate = { beats: 1, total: 4, inLine: 2 };
  body.read = ["It has beaten the estimate in 1 of its last 4 reports, and come in line with it in 2."];
  delete body.justReported;
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: the record names the in-line reports and the rows agree with it`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/MRVL", mrvl);
    await page.goto("./t/MRVL");
    const card = page.locator("section.card", { hasText: "How it's reacted" });
    await expect(card.locator("h4")).toHaveText(/1\/4 beats · 2 in line/);
    const tones = await card.locator("td[data-tone]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tone")));
    expect(tones).toEqual(["inline", "inline", "miss", "beat"]);
    await expect(card.locator("td[data-tone=inline]").first()).toHaveText("-0.3%"); // 0142 keeps the exact figure, in a neutral colour
    await expect(card.locator("td[data-tone=inline].pos, td[data-tone=inline].neg")).toHaveCount(0);
    // The chart's dots (oldest first) use the same rule.
    expect(await card.locator(".rx-dot").evaluateAll((els) => els.map((e) => e.getAttribute("data-tone")))).toEqual(["beat", "miss", "inline", "inline"]);
    await expect(page.locator(".read")).toContainText("come in line with it in 2");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await card.screenshot({ path: test.info().outputPath(`beat-record-${w}.png`) });
  });
}
