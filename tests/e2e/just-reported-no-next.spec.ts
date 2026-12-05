import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0141: the day after PVH's Dec 3 report the feed listed no row at all (no next quarter yet). The worker now leads
// with Nasdaq's newest report as `justReported` (unit-tested in justReportedFromHistory0141.test.ts); here the sheet
// gets that shape: a latest-report card on screen, no "What to watch" preview for a report it never names.
const nvdaAs = (sym: string) => JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', JSON.stringify(sym)));

test("a report out this week with no next date leads the sheet, with no preview box (0141)", async ({ page }) => {
  await page.route("**/api/ticker/PVH", async (r) => {
    const body = nvdaAs("PVH");
    body.profile = { ...body.profile, name: "PVH Corp." };
    body.next = null;
    body.justReported = { date: "2026-10-29", session: "bmo", quarter: 3, year: 2027, periodEnd: "2026-10", epsE: 2.6763, epsA: 2.87, currency: "USD" };
    body.history = [{ date: "2026-10-29", session: "bmo", period: "Oct 2026", epsE: 2.6763, epsA: 2.87, surprisePct: 7.24, move: 6.06 }, ...body.history];
    body.read = [
      "PVH Corp. reported Q3 on Thursday, Oct 29 before the opening bell: $2.87 a share against $2.68 expected, a beat of 7%.",
      "PVH Corp.'s next report date isn't known yet: our data feed doesn't list one, and we haven't found the company's announcement.",
    ];
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("./t/PVH");
  const just = page.locator(".just-reported");
  await expect(just).toContainText("Just reported · Q3, quarter ending Oct 2026");
  await expect(just).toContainText("$2.87");
  await expect(just).toContainText("Beat by 7%");
  // Above the fold on a phone and on a desktop.
  const box = await just.boundingBox();
  expect(box && box.y + Math.min(box.height, 80)).toBeLessThan(page.viewportSize()!.height);
  await expect(page.locator(".next-card")).toHaveCount(0);
  await expect(page.getByText("What to watch in this report")).toHaveCount(0);
  await expect(page.getByText(/next report date isn't known yet/)).toBeVisible();
  const w = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
  expect(w).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/0141-no-next-${test.info().project.name}.png` });
});
