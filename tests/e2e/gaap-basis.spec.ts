import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0149: Chewy's $0.19 estimate is a GAAP consensus while the company headlines adjusted EPS. The sheet's hero card says
// "EPS est (GAAP)" and one line under it says the company headlines a different figure; The Read names the basis.
// A company not on the list keeps a plain "EPS est".
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const sheetFor = (sym: string, next: Record<string, unknown>, read: string[] = []) => async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', `"${sym}"`));
  body.next = { ...body.next, date: "2026-11-04", session: "bmo", quarter: 3, year: 2027, epsE: 0.1893, ...next };
  delete body.next.projected; delete body.next.nasdaq; delete body.next.hs; delete body.next.feedDay; delete body.next.unchecked;
  delete body.justReported;
  if (read.length) body.read = read;
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

test("a GAAP-basis estimate is labelled on the hero card, with the headline line under it", async ({ page }) => {
  await page.route("**/api/ticker/CHWY", sheetFor("CHWY", { estBasis: { est: "gaap", headline: "adjusted" } }, ["Wall Street expects $0.19 a share on a GAAP basis, versus $0.20 last quarter. This estimate is on GAAP (official) earnings a share."]));
  await page.route("**/api/ticker/ZZZZ", sheetFor("ZZZZ", {}));
  await page.goto("./t/CHWY");
  const card = page.locator(".next-card");
  const stat = card.locator(".nc-stats > div").first();
  await expect(stat.locator("dt")).toHaveText(/EPS est\s*\(GAAP\)/);
  await expect(stat.locator("dd")).toHaveText("$0.19");
  await expect(card.getByTestId("nc-est-basis")).toContainText("headlines adjusted EPS");
  await expect(card.getByTestId("nc-est-basis")).not.toContainText(/\$\d/);
  await expect(page.locator(".read")).toContainText("on a GAAP basis");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await card.screenshot({ path: test.info().outputPath("gaap-basis-card.png") });

  await page.goto("./t/ZZZZ");
  await expect(page.locator(".next-card .nc-stats > div").first().locator("dt")).toHaveText("EPS est");
  await expect(page.locator(".next-card").getByTestId("nc-est-basis")).toHaveCount(0);
});
