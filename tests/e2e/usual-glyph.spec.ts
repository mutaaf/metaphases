import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0212: a company date with no stated session (WFC: Jan 14, its notice names none, its filings come out before the
// open) reads "Time not announced · usually before the open" on the sheet. The sheet's phase icon, the Watchlist row
// and Hype Check draw before-the-open marked as the usual time, as the calendar tile does, never as the company's word.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const sheetFor = (sym: string, next: Record<string, unknown>) => async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', `"${sym}"`));
  delete body.next.projected; delete body.next.nasdaq; delete body.next.hs; delete body.justReported;
  body.next = { ...body.next, date: "2026-11-12", session: "", quarter: 4, year: 2026, confirmed: "https://example.com/notice", ...next };
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

test.describe("a company date with no stated session", () => {
  test.use({ seedWatch: ["WFC", "ADSK"] });

  test("the Watchlist row, the sheet icon and Hype Check draw the usual time, marked as usual", async ({ page }, info) => {
    await page.route("**/api/ticker/WFC", sheetFor("WFC", { usual: "bmo" }));
    await page.route("**/api/ticker/ADSK", sheetFor("ADSK", { session: "amc" }));
    await page.goto("./watchlist");
    const wfc = page.locator(".wl-row", { hasText: "WFC" });
    await expect(wfc.locator(".wl-next .phase")).toHaveAttribute("aria-label", "Before open, usual time (not announced)");
    await expect(wfc.locator(".wl-next .phase")).toHaveClass(/phase-bmo/);
    await expect(wfc.locator(".wl-next")).toContainText(/usual time/i);
    // A stated session is unchanged: no "usual" mark.
    const adsk = page.locator(".wl-row", { hasText: "ADSK" });
    await expect(adsk.locator(".wl-next .phase")).toHaveAttribute("aria-label", "After close");
    await expect(adsk.locator(".wl-next")).not.toContainText(/usual/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`0212-watchlist-${info.project.name}.png`) });

    await wfc.click();
    const card = page.locator(".next-card");
    await expect(card.getByTestId("nc-session")).toContainText("Time not announced · usually before the open");
    await expect(card.locator(".nc-phase .phase")).toHaveAttribute("aria-label", "Before open, usual time (not announced)");
    await card.screenshot({ path: info.outputPath(`0212-sheet-${info.project.name}.png`) });

    await page.goto("./check?text=%24WFC");
    const dd = page.locator("dt", { hasText: "Next report" }).locator("xpath=following-sibling::dd");
    await expect(dd.locator(".phase")).toHaveAttribute("aria-label", "Before open, usual time (not announced)");
    await expect(dd).toContainText("time not announced; usually before the open");
    await expect(dd).not.toContainText("before the market opens"); // never phrased as the company's word
    await page.screenshot({ path: info.outputPath(`0212-check-${info.project.name}.png`) });
  });

  test("Hype Check names an after-the-close habit in its own words", async ({ page }) => {
    await page.route("**/api/ticker/WFC", sheetFor("WFC", { usual: "amc" }));
    await page.goto("./check?text=%24WFC");
    const dd = page.locator("dt", { hasText: "Next report" }).locator("xpath=following-sibling::dd");
    await expect(dd.locator(".phase")).toHaveAttribute("aria-label", "After close, usual time (not announced)");
    await expect(dd).toContainText("on Nov 12 (time not announced; usually after the close)");
    await expect(dd).not.toContainText("after the market closes");
  });
});
