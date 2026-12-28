import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";

// 0237: Compass said "We don't follow KBH yet" while KB Home's sheet was full: its next report (Mar 22) simply falls
// after the two-month window. Now the line says that; only a symbol with nothing anywhere (ZZZZ) is "not followed".
// Frozen clock Oct 31 → window Oct 26 – Dec 25. KBH and ZZZZ aren't in data/universe.json.
const HOLD = [{ s: "VOO", v: 25000 }, { s: "KBH", v: 4000 }, { s: "ZZZZ", v: 100 }];
const NVDA = JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8"));
const EMPTY = { symbol: "ZZZZ", profile: null, quote: null, next: null, history: [], quarters: [], read: [], spark: [], chart: null, street: null, expectedMove: null, beatRate: null, compass: { score: null, grade: null, factors: [] }, setup: { score: null, grade: null, factors: [], trend: "—", rsi: null, atrPct: null, from52wHigh: null }, warnings: [] };
const KBH = { ...NVDA, symbol: "KBH", profile: { ...NVDA.profile, name: "KB Home" }, next: { date: "2027-03-22", session: "amc", quarter: 1, year: 2027, epsE: 0.47, revE: 1086560737, currency: "USD", projected: true } };

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-12-25", events: [{ s: "AAPL", d: "2026-11-05", h: "amc", q: 4, y: 2026, eE: 1.7, eA: null, rE: null, rA: null, t: 0 }], warnings: [] }) }));
  await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(KBH) }));
  await page.route("**/api/ticker/ZZZZ", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(EMPTY) }));
  await page.addInitScript((holdings) => {
    const k = "metaphases:v1";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    localStorage.setItem(k, JSON.stringify({ ...cur, holdings }));
  }, HOLD);
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`Compass says KB Home reports after the window, and only ZZZZ is not followed (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("./compass");
    const kbh = page.locator('[data-testid="ex-outside"][data-s="KBH"]');
    await expect(kbh).toHaveText("KBH doesn't report in the next two months (next: around Mar 22).");
    await expect(page.getByTestId("ex-unknown")).toHaveText("We don't follow ZZZZ yet, so its reports aren't shown here.");
    const body = await page.locator(".compass").innerText();
    expect(body).not.toContain("don't follow KBH");
    expect(body).not.toMatch(/undefined|NaN|next: \)/);
    for (const el of await page.locator('[data-testid="ex-outside"], [data-testid="ex-unknown"]').all()) {
      expect(await el.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    }
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])).toEqual([w, w]);
    await kbh.locator("xpath=..").screenshot({ path: test.info().outputPath(`compass-outside-${w}.png`) });
  });
}
