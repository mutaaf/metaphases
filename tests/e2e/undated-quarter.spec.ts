import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0182: Goldman Sachs' feed skips its December quarter and projects April's Q1. The worker sends the December quarter as
// next with no date (`undated`, unit-tested in undatedQuarter0182.test.ts); here the sheet and Compass get that shape.
const nvdaAs = (sym: string) => JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', JSON.stringify(sym)));
const gs = () => {
  const body = nvdaAs("GS");
  body.profile = { ...body.profile, name: "The Goldman Sachs Group, Inc." };
  body.justReported = undefined;
  body.next = { date: "", session: "", quarter: 4, year: 2026, periodEnd: "2026-12", epsE: null, revE: null, currency: "USD", undated: true, around: "mid-January", lastYear: "2026-01-15" };
  body.read = ["The Goldman Sachs Group, Inc.'s Q4 report date hasn't been found yet: it reported the same quarter last year on Thursday, Jan 15, so it's usually out mid-January. Our data feed skips to the quarter after it, so we don't show that date as the next report."];
  return body;
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`GS's sheet says the December quarter's date isn't found, never April (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/GS", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(gs()) }));
    await page.goto("./t/GS");
    const card = page.locator(".next-card");
    await expect(card.locator("h3")).toHaveText("Date not found yet");
    await expect(card).toContainText("Q4");
    await expect(card).toContainText("Dec 2026");
    await expect(page.getByTestId("nc-undated")).toContainText("usually out mid-January");
    // The chart's month axis says "Apr"; the next-report card and the share text never do.
    await expect(card).not.toContainText("Apr");
    await expect(card).not.toContainText("Q1");
    await expect(page.getByTestId("nc-session")).toHaveCount(0);
    const over = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
    expect(over).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/0182-gs-sheet-${w}.png` });
  });

  test(`Compass names a GS holding whose report date isn't found (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/GS", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(gs()) }));
    await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-12-25", events: [{ s: "JPM", d: "2026-11-10", h: "bmo", q: 4, y: 2026, eE: 5, eA: null, rE: null, rA: null, t: 0 }], warnings: [] }) }));
    await page.addInitScript(() => {
      const k = "metaphases:v1";
      const cur = JSON.parse(localStorage.getItem(k) || "{}");
      localStorage.setItem(k, JSON.stringify({ ...cur, holdings: [{ s: "JPM", v: 6000 }, { s: "GS", v: 5000 }] }));
    });
    await page.goto("./compass");
    const row = page.getByTestId("ex-undated");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("GS");
    await expect(row).toContainText("Date not found yet");
    await expect(row).toContainText("Usually mid-January");
    await expect(row).toContainText("$5");
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])).toEqual([w, w]);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/0182-gs-compass-${w}.png` });
  });
}
