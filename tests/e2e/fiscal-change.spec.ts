import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0163: FedEx moved its fiscal year to end in December. The worker leaves out the feed's old-habit "Q3 2027" Mar 17 row
// and sends `next: null` with a `fiscal` note (unit-tested in fiscalChange0163.test.ts); here the sheet gets that shape.
const nvdaAs = (sym: string) => JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', JSON.stringify(sym)));
const NOTE = "FedEx Corp changed its fiscal year to end in December, so its next report isn't on the old schedule, and we haven't found the company's announcement of the date yet.";
const SRC = "https://www.sec.gov/Archives/edgar/data/1048911/000104891126000131/fdx-20260930.htm";

test("a company that changed its fiscal year shows 'Date not announced' and why, with no quarter or old-habit date (0163)", async ({ page }) => {
  await page.route("**/api/ticker/FDX", async (r) => {
    const body = nvdaAs("FDX");
    body.profile = { ...body.profile, name: "FedEx Corp" };
    body.next = null;
    body.justReported = undefined;
    body.fiscal = { note: NOTE, source: SRC };
    body.read = [NOTE, "Only one recent report has an estimate we can grade it against, and that one beat it."];
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("./t/FDX");
  const card = page.getByTestId("nc-fiscal");
  await expect(card).toBeVisible();
  await expect(card.locator("h3")).toHaveText("Date not announced");
  await expect(card).toContainText("changed its fiscal year to end in December");
  await expect(card.getByRole("link", { name: "The filing" })).toHaveAttribute("href", SRC);
  const sheet = page.locator("[role=dialog]").first();
  await expect(sheet).not.toContainText("Q3 2027");
  await expect(sheet).not.toContainText("Mar 17");
  await expect(page.getByText("What to watch in this report")).toHaveCount(0);
  const box = await card.boundingBox();
  expect(box && box.y + Math.min(box.height, 80)).toBeLessThan(page.viewportSize()!.height);
  const w = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
  expect(w).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/0163-fiscal-${test.info().project.name}.png` });
});
