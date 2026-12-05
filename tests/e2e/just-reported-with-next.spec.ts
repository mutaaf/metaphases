import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0144: the day after Salesforce's Dec 2 report the feed already projected the next quarter ("around Feb 23"), and the
// sheet led with that projection. The worker now sends `justReported` beside the projected `next` (unit-tested in
// justReportedWithNext0144.test.ts); here the sheet gets that shape: the report just out first, above the fold, the
// projected next report after it, and no "What to watch" preview for a February report.
const nvdaAs = (sym: string) => JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', JSON.stringify(sym)));

test("a report out this week leads the sheet ahead of the projected next quarter (0144)", async ({ page }) => {
  await page.route("**/api/ticker/CRM", async (r) => {
    const body = nvdaAs("CRM");
    body.profile = { ...body.profile, name: "Salesforce Inc" };
    body.next = { date: "2027-01-26", session: "amc", quarter: 4, year: 2027, periodEnd: "2027-01", epsE: 3.6, revE: null, currency: "USD", projected: true };
    body.justReported = { date: "2026-10-29", session: "amc", quarter: 3, year: 2027, periodEnd: "2026-10", epsE: 3.4717, epsA: 4.14, currency: "USD" };
    body.history = [{ date: "2026-10-29", session: "amc", period: "Oct 2026", epsE: 3.4717, epsA: 4.14, surprisePct: 19.25, move: 4.1 }, ...body.history];
    body.read = [
      "Salesforce Inc reported Q3 on Thursday, Oct 29 after the close: $4.14 a share against $3.47 expected, a beat of 19%.",
      "Salesforce Inc's next report is expected around Tuesday, Jan 26, but we haven't found the company's announcement of the date yet.",
    ];
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("./t/CRM");
  const just = page.locator(".just-reported");
  await expect(just).toContainText("Just reported · Q3, quarter ending Oct 2026");
  await expect(just).toContainText("$4.14");
  await expect(just).toContainText("Beat by 19%");
  const box = await just.boundingBox();
  expect(box && box.y + Math.min(box.height, 80)).toBeLessThan(page.viewportSize()!.height);
  // The projection comes after the report, labelled as projected.
  const next = page.locator(".next-card");
  await expect(next).toContainText("Around");
  await expect(next.getByTestId("nc-projected")).toBeVisible();
  const nb = await next.boundingBox();
  expect(nb!.y).toBeGreaterThan(box!.y);
  await expect(page.getByText("What to watch in this report")).toHaveCount(0);
  await expect(page.locator(".read li").first()).toContainText("reported Q3");
  const w = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
  expect(w).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/0144-with-next-${test.info().project.name}.png` });
});
