// 0020: on Fri–Sun, Today ends with the week's recap (clock frozen on Saturday Oct 31; the recorded week has Oct 26's reports).
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// The recorded October read says Oct 27–30 didn't load, and a week with a failed day shows no recap (tested below).
// The recap's own read of Mon–Fri is served whole here: the same rows, no failures.
const WEEK = JSON.stringify({ ...JSON.parse(readFileSync(new URL("../fixtures/calendar-2026-10.json", import.meta.url), "utf8")), from: "2026-10-26", to: "2026-10-30", warnings: [] });

async function openRecap(page: Page) {
  await page.goto("./today");
  const story = page.locator(".story");
  await expect(story).toHaveClass(/story-mood/);
  const tabs = page.getByRole("tab");
  // The recap reads its own week, so it can join a moment after the other cards.
  await expect(async () => {
    await tabs.nth((await tabs.count()) - 2).click();
    await expect(story).toHaveClass(/story-recap/, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  return story;
}

test.describe("weekly recap (0020)", () => {
  test.use({ lens: "everyday" });
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/calendar?from=2026-10-26&to=2026-10-30**", (r) => r.fulfill({ contentType: "application/json", body: WEEK }));
  });

  test.describe("her companies reported", () => {
    test.use({ seedWatch: ["VZ", "NUE", "AAPL"] });
    test("lists them with the calendar's result chips and shares her tickers", async ({ page }) => {
      const story = await openRecap(page);
      await expect(story.locator(".st-why")).toHaveText("Your week in earnings");
      await expect(story.getByTestId("recap-line")).toHaveText("2 reported · 1 mixed · 1 in line");
      const rows = story.locator(".st-recap li");
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText("VZ");
      await expect(rows.nth(0).locator(".chip")).toHaveText("In line");
      await expect(rows.nth(1).locator(".chip")).toHaveText("Mixed");
      await expect(story).not.toContainText(/\b(buy|sell)\b/i);
      const req = page.waitForRequest(/\/og\/story\/recap\.png/);
      const dl = page.waitForEvent("download");
      await story.getByRole("button", { name: /share this card/i }).click();
      expect(new URL((await req).url()).searchParams.get("s")).toBe("VZ,NUE");
      expect((await dl).suggestedFilename()).toBe("metaphases-recap.png");
    });
  });

  test("none of hers reported: the week's biggest reports, judged the same way", async ({ page }) => {
    const story = await openRecap(page);
    await expect(story.locator(".st-why")).toHaveText("The week in earnings");
    await expect(story.getByRole("heading", { level: 2 })).toHaveText("The week's biggest reports.");
    const rows = story.locator(".st-recap li");
    await expect(rows).toHaveCount(6);
    await expect(rows.first()).toContainText("VZ");
    await expect(story.locator(".st-recap li", { hasText: "PSA" }).locator(".chip")).toHaveText("Basis differs"); // FFO against a GAAP estimate
    await expect(story).not.toContainText(/your watchlist/i);
    await expect(story.getByTestId("recap-none")).toHaveText("None of your companies reported this week.");
    const req = page.waitForRequest(/\/og\/story\/recap\.png/);
    await story.getByRole("button", { name: /share this card/i }).click();
    expect(new URL((await req).url()).search).toBe("");
  });

  test("a week that didn't load shows no recap rather than a short or empty one", async ({ page }) => {
    await page.route("**/api/calendar?from=2026-10-26**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-10-30", events: [], asOf: "", warnings: ["Couldn't load 2026-10-27 — showing the rest."] }) }));
    await page.goto("./today");
    await expect(page.locator(".story")).toHaveClass(/story-mood/);
    const tabs = page.getByRole("tab");
    await page.waitForTimeout(800);
    const n = await tabs.count();
    for (let k = 0; k < n; k++) {
      await tabs.nth(k).click();
      await expect(page.locator(".story")).not.toHaveClass(/story-recap/);
    }
  });

  test.describe("twelve of hers reported", () => {
    test.use({ seedWatch: ["VZ", "WELL", "CDNS", "PSA", "NUE", "HIG", "CINF", "BRO", "PFG", "ARE", "AMKR", "PSMT", "WHR"] });
    test("a phone shows 12 rows, and the share button can be reached", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const story = await openRecap(page);
      await expect(story.locator(".st-recap li")).toHaveCount(12);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const share = story.getByRole("button", { name: /share this card/i });
      await share.scrollIntoViewIfNeeded();
      await expect(share).toBeInViewport();
      await page.screenshot({ path: test.info().outputPath("recap-390-12.png"), fullPage: true });
    });
  });

  for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`fits at ${vp.width}px`, async ({ page }) => {
      await page.setViewportSize(vp);
      const story = await openRecap(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const box = (await story.boundingBox())!;
      for (const li of await story.locator(".st-recap li").all()) {
        const b = (await li.boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
      }
      await page.screenshot({ path: test.info().outputPath(`recap-${vp.width}.png`) });
    });
  }
});
