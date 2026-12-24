import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0224: Bio-Techne was acquired on Dec 2, 2026, yet its sheet showed "$72.99 +0.15%" and "Around Tuesday, February 2".
// The worker now sends `next: null`, a `gone` note and a `stale` last trade (unit-tested in delisted0224.test.ts); here
// the sheet gets that shape.
const nvdaAs = (sym: string) => JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', JSON.stringify(sym)));
const NOTE = "Bio-Techne stopped trading on Dec 2, 2026 (acquired). There's no next report.";

test("a company that stopped trading says so, with a last trade and no change or projected date (0224)", async ({ page }) => {
  await page.route("**/api/ticker/TECH", async (r) => {
    const body = nvdaAs("TECH");
    body.profile = { ...body.profile, name: "Bio-Techne" };
    body.next = null;
    body.justReported = undefined;
    body.quote = { price: 72.99, change: 0.11, changePct: 0.15, prevClose: 72.88, asOf: 1796083200, stale: true };
    body.gone = { note: NOTE, day: "2026-12-02" };
    body.read = [NOTE];
    body.setup = { ...body.setup, score: null, grade: null, factors: [], trend: "No longer trading" };
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("./t/TECH");
  const card = page.getByTestId("nc-gone");
  await expect(card).toBeVisible();
  await expect(card.locator("h3")).toHaveText("No longer trading");
  await expect(card).toContainText("stopped trading on Dec 2, 2026 (acquired)");
  const sheet = page.locator("[role=dialog]").first();
  await expect(page.getByTestId("quote-last")).toContainText("$72.99");
  await expect(page.getByTestId("quote-last")).toContainText("Last trade Tue, Dec 1");
  await expect(sheet).not.toContainText("+0.15%");
  await expect(sheet).not.toContainText("Around");
  await expect(page.getByText("What to watch in this report")).toHaveCount(0);
  const w = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
  expect(w).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/0224-gone-${test.info().project.name}.png` });
});

test("a renamed ticker points to its new one (0224)", async ({ page }) => {
  await page.route("**/api/ticker/ZI", async (r) => {
    const body = nvdaAs("ZI");
    body.profile = { ...body.profile, name: "ZoomInfo" };
    body.next = null;
    body.justReported = undefined;
    body.gone = { note: "ZoomInfo now trades as GTM. This page's ticker is its old one.", to: "GTM" };
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("./t/ZI");
  const card = page.getByTestId("nc-gone");
  await expect(card.locator("h3")).toHaveText("Now trades as GTM");
  await card.getByRole("link", { name: "Open GTM" }).click();
  await expect(page).toHaveURL(/(\/t\/|[?&]t=)GTM$/);
  await expect(page.locator("[role=dialog] .eyebrow").first()).toContainText("GTM");
});
