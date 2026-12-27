// 0236: the quarterly card points at the reaction table ABOVE it, marks EPS "≈" as derived, and says when the newest
// reported quarter (KB Home's Nov quarter, reported Dec 17) isn't in the filings yet.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const nvda = () => JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8"));

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`quarterly card at ${size.width}: table above, derived EPS, newest quarter not filed yet`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await page.goto("./t/NVDA");
    const sheet = page.locator(".sheet");
    const q = sheet.locator(".qtrend");
    await expect(q).toBeVisible();
    await expect(q.locator("[data-testid=qt-note]")).toContainText("reaction table above");
    await expect(q).not.toContainText("below");
    await expect(q.locator("[data-testid=qt-note]")).toContainText("may not match the basic or diluted EPS the company prints");
    await expect(q.locator(".qt-legend")).toContainText("EPS ≈ $2.46");
    await expect(q.locator("[data-testid=qt-pending]")).toHaveCount(0);
    // The reaction table really is above the card.
    const order = await page.evaluate(() => {
      const t = document.querySelector(".sheet .rx-table"), c = document.querySelector(".sheet .qtrend");
      return t && c ? t.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING : -1;
    });
    expect(order).toBeGreaterThan(0);

    // KBH-shaped: the newest report (Nov quarter, Dec 17) is newer than the card's last filed period.
    await page.route("**/api/ticker/NVDA", async (r) => {
      const body = nvda();
      body.history = [{ ...body.history[0], date: "2026-10-28", period: "Oct 2026" }, ...body.history];
      await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto("./t/NVDA?v=2");
    await expect(q.locator("[data-testid=qt-pending]")).toHaveText("The Oct ’26 quarter isn’t in these figures yet: they come from filings, which can trail the results release.");
    expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth)))).toBeLessThanOrEqual(1);
    await q.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`qtrend-${size.width}.png`) });
  });
}
