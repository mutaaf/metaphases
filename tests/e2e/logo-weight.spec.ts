import { test, expect } from "./fixtures";

// 0071: on a phone's first visit, logos (full-size PNGs drawn at 40 px) used to hold up the `load` event:
// ~45 of them, 1.46 MB. At most 12 may be requested before `load`; the rest wait until they're near the screen.
test.use({ viewport: { width: 390, height: 844 } });

test("a phone's first visit requests no more than 12 logos before load", async ({ page }) => {
  // Logos answer slowly, as the CDN's full-size PNGs do on a phone connection.
  await page.route("https://static2.finnhub.io/**", async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.fulfill({ status: 404, body: "" }); });
  // A slow image in the page holds `load` back past the calendar's first paint, as a slow font or a weak
  // connection does on a cold phone: every logo the page asks for by then counts against `load`.
  await page.route("**/__slow.png", async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); await r.fulfill({ status: 404, body: "" }); });
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const i = new Image(); i.src = "/__slow.png"; i.style.display = "none"; document.body.append(i); }));
  let logos = 0, beforeLoad = -1;
  page.on("request", (r) => { if (r.url().includes("static2.finnhub.io")) logos++; });
  page.once("load", () => { beforeLoad = logos; });
  await page.goto("./");
  await expect(page.locator(".tile").first()).toBeVisible();
  await page.waitForLoadState("load");
  await page.waitForTimeout(1000);
  expect(beforeLoad).toBeGreaterThanOrEqual(0);
  expect(beforeLoad).toBeLessThanOrEqual(12);
});

test("logos further down the page still load once scrolled to", async ({ page }) => {
  const asked = new Set<string>();
  page.on("request", (r) => { if (r.url().includes("static2.finnhub.io")) asked.add(r.url().split("/").pop()!); });
  await page.goto("./");
  await expect(page.locator(".tile").first()).toBeVisible();
  await page.waitForLoadState("load");
  const last = page.locator(".tile").last();
  await last.scrollIntoViewIfNeeded();
  await expect.poll(() => asked.size, { timeout: 5000 }).toBeGreaterThan(12);
});
