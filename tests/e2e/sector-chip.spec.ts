import { test, expect } from "./fixtures";

// 0178: the sector chip cut the sector at its first space, so Nov 2 read "REAL" (O), "HEALTH" (IDXX),
// "INFORMATION" (AAPL) and "CONSUMER" for both Clorox (Staples) and Marriott (Discretionary).
const DAY = "2026-11-02";
const WANT: [string, string, string][] = [
  ["O", "Real estate", "Real Estate"], ["IDXX", "Health care", "Health Care"], ["AAPL", "Tech", "Information Technology"],
  ["CLX", "Staples", "Consumer Staples"], ["MAR", "Discretionary", "Consumer Discretionary"], ["FOXA", "Telecom & media", "Communication Services"],
];

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Nov 2 drawer at ${size.width}: whole sector names on the chip, the full name in its title`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`./?d=${DAY}&day=${DAY}`);
    const view = page.locator(".drawer[role=dialog]");
    for (const [s, label, full] of WANT) {
      const row = view.locator(".erow").filter({ has: page.locator(".erow-id b").getByText(s, { exact: true }) }).first();
      const chip = row.getByTestId("sec-chip");
      await expect(chip, s).toHaveText(label);
      await expect(chip, s).toHaveAttribute("title", full);
      // The chip stays inside its row and its drawer (it overflows its own grid track under the logo by design).
      const spill = await chip.evaluate((el) => { const r = el.getBoundingClientRect(); const row = el.closest(".erow")!.getBoundingClientRect(); const d = el.closest(".drawer")!.getBoundingClientRect(); return Math.max(r.right - row.right, r.right - d.right, row.left - r.left); });
      expect(spill, s).toBeLessThanOrEqual(0.5);
    }
    await expect(view.getByTestId("sec-chip").filter({ hasText: /^(Real|Health|Information|Consumer|Communication)$/i })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await view.evaluate((d) => d.scrollWidth - d.clientWidth), "the drawer scrolls sideways").toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/0178-sector-chip-${size.width}.png`, fullPage: false });
  });
}
