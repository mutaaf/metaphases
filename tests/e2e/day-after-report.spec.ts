import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0157: the day after a company-dated report that Nasdaq hasn't listed yet (lululemon, Dec 8 after the close), the sheet
// leads with that report, figures pending, and the beat record says it stops before it. The e2e clock is frozen at
// Sat 2026-10-31, so the report here is Fri, Oct 30.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const lulu = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"LULU"'));
  body.next = null;
  body.justReported = { date: "2026-10-30", session: "amc", quarter: 3, year: 2027, epsE: 0.99, epsA: null, currency: "USD" };
  body.history = [{ ...body.history[0], date: "2026-10-30", session: "amc", epsE: null, epsA: null, surprisePct: null, move: null }, ...body.history.slice(0, 3)];
  body.beatRate = { beats: 3, total: 3, before: "2026-10-30" };
  body.read = [
    "lululemon athletica inc. reported Q3 yesterday (Friday, Oct 30) after the close; the per-share result isn't in our data yet.",
    "Before the Fri, Oct 30 report, which isn't counted yet, it had beaten the estimate in 3 of its last 3.",
  ];
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: the report just out leads the sheet, figures pending, above the fold`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/LULU", lulu);
    await page.goto("./t/LULU");
    const card = page.locator("section.just-reported");
    await expect(card).toBeVisible();
    await expect(card.getByTestId("jr-result")).toHaveText("Figures not in yet");
    const box = await card.boundingBox();
    expect(box && box.y + box.height).toBeLessThanOrEqual(h);
    await expect(page.locator(".read")).toContainText("the per-share result isn't in our data yet");
    await expect(page.locator(".read")).toContainText("which isn't counted yet");
    await expect(page.locator(".read")).not.toContainText("last quarter");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`day-after-${w}.png`) });
  });
}
