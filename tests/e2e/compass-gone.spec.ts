import { test, expect } from "./fixtures";

// 0226: Compass counted TECH's and ZI's dollars in the portfolio total but named neither. Bio-Techne was acquired
// (data/delisted.json: stopped Dec 2, 2026) and ZoomInfo trades as GTM, so each gets one line, and ZI's swaps to GTM.
const HOLD = [{ s: "VOO", v: 20000 }, { s: "QQQ", v: 8000 }, { s: "AAPL", v: 5000 }, { s: "TECH", v: 2000 }, { s: "ZI", v: 1000 }];

test.beforeEach(async ({ page }) => {
  const events = [{ s: "AAPL", d: "2026-11-05", h: "amc", q: 4, y: 2026, eE: 1.7, eA: null, rE: null, rA: null, t: 0 }];
  await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-12-25", events, warnings: [] }) }));
  await page.addInitScript((holdings) => {
    const k = "metaphases:v1";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    localStorage.setItem(k, JSON.stringify({ ...cur, holdings }));
  }, HOLD);
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`Compass names an acquired holding and a renamed ticker (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("./compass");
    const card = page.getByTestId("ex-gone");
    await expect(card).toBeVisible();
    const lines = card.getByTestId("ex-gone-line");
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toHaveText("TECH: Bio-Techne stopped trading on Dec 2, 2026 (acquired). It has no reports to come.");
    await expect(lines.nth(1)).toContainText("ZI: ZoomInfo Intermediate now trades as GTM.");
    await expect(card.getByTestId("ex-gone-money")).toHaveText("The $3K in TECH and ZI counts in your portfolio but not in money riding on reports.");
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])).toEqual([w, w]);
    await card.screenshot({ path: test.info().outputPath(`compass-gone-${w}.png`) });
  });
}

test("Tapping 'Use GTM instead' swaps ZI for GTM in the holdings and remaps, keeping unsaved edits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // GTM with nothing on its sheet (0237: a sheet with a next date says that instead of "not followed").
  await page.route("**/api/ticker/GTM", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ symbol: "GTM", profile: null, quote: null, next: null, history: [] }) }));
  await page.goto("./compass");
  const box = page.locator("#holdings-input");
  // An edit not yet mapped stays as written ("12k" is not rewritten).
  await box.fill("VOO 20000\nQQQ 8000\nAAPL 5000\nTECH 2000\nzi 1000\nMSFT 12k");
  await page.getByTestId("ex-gone-swap").click();
  await expect(box).toHaveValue("VOO 20000\nQQQ 8000\nAAPL 5000\nTECH 2000\nGTM 1000\nMSFT 12k");
  const lines = page.getByTestId("ex-gone-line");
  await expect(lines).toHaveCount(1);
  await expect(lines.first()).toHaveAttribute("data-s", "TECH");
  await expect(page.getByTestId("ex-gone-money")).toHaveText("The $2K in TECH counts in your portfolio but not in money riding on reports.");
  // GTM is outside the companies we follow: said so, not silent.
  await expect(page.getByTestId("ex-unknown")).toHaveText("We don't follow GTM yet, so its reports aren't shown here.");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("metaphases:v1") || "{}").holdings);
  expect(saved.map((x: { s: string }) => x.s)).toEqual(["VOO", "QQQ", "AAPL", "TECH", "GTM"]);
});

test("A renamed ticker that still has a report row keeps its row and isn't called idle money", async ({ page }) => {
  await page.unroute("**/api/calendar**");
  const events = [{ s: "ZI", d: "2026-11-10", h: "amc", q: 3, y: 2026, eE: 0.2, eA: null, rE: null, rA: null, t: 0 }];
  await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-12-25", events, warnings: [] }) }));
  await page.goto("./compass");
  await expect(page.locator(".ex-row", { hasText: "ZI" })).toHaveCount(1);
  await expect(page.getByTestId("ex-gone-line")).toHaveCount(2);
  await expect(page.getByTestId("ex-gone-money")).toHaveText("The $2K in TECH counts in your portfolio but not in money riding on reports.");
});
