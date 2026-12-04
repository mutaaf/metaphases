import { test, expect } from "./fixtures";

// 0071: on a phone's first visit, logos (full-size PNGs drawn at 40 px) used to hold up the `load` event:
// ~45 of them, 1.46 MB. At most 12 may be requested before `load`; the rest wait until they're near the screen.
test.use({ viewport: { width: 390, height: 844 } });

// 1×1 PNG standing in for a company logo.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

test("a phone's first visit requests no more than 12 logos before load, the rest after it", async ({ page }) => {
  // A slow image in the page holds `load` back past the calendar's first paint, as a slow font or a weak
  // connection does on a cold phone: every logo the page asks for by then counts against `load`.
  await page.route("**/__slow.png", async (r) => { await new Promise((ok) => setTimeout(ok, 4000)); await r.fulfill({ status: 404, body: "" }); });
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const i = new Image(); i.src = "/__slow.png"; i.style.display = "none"; document.body.append(i); }));
  // Logos answer slowly, as the CDN's full-size PNGs do on a phone connection.
  await page.route("https://static2.finnhub.io/**", async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.fulfill({ status: 404, body: "" }); });
  let logos = 0, beforeLoad = -1, loaded = false;
  page.on("request", (r) => { if (r.url().includes("static2.finnhub.io")) logos++; });
  page.once("load", () => { beforeLoad = logos; loaded = true; });
  await page.goto("./", { waitUntil: "commit" });
  // Bring the calendar on screen before `load`: far more than 12 tiles are now near the screen.
  const cal = page.locator(".cell-tiles .tile").first();
  await expect(cal).toBeAttached({ timeout: 15000 });
  await cal.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(loaded, "the slow image still holds load").toBe(false);
  const near = await page.locator(".cell-tiles .tile").evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > -200 && r.top < innerHeight + 200; }).length);
  expect(near).toBeGreaterThan(12);
  await page.waitForLoadState("load");
  expect(beforeLoad).toBeGreaterThan(0);
  expect(beforeLoad).toBeLessThanOrEqual(12);
  // The tiles that waited start once the page has loaded.
  await expect.poll(() => logos, { timeout: 5000 }).toBeGreaterThan(12);
});

test("logos further down the page load and replace the monogram once scrolled to", async ({ page }) => {
  await page.route("https://static2.finnhub.io/**", (r) => r.fulfill({ contentType: "image/png", body: PNG }));
  await page.goto("./");
  await page.waitForLoadState("load");
  const last = page.locator(".cell-tiles .tile").last();
  await expect(last).toBeAttached();
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator("img:not(.tile-pending)")).toBeVisible();
  await expect(last).not.toHaveClass(/tile-mono/);
  await expect(last.locator("b")).toHaveCount(0);
});

test("a sheet's tile shows the new company's monogram until its own logo arrives", async ({ page }) => {
  let hold = false;
  await page.route("https://static2.finnhub.io/**", async (r) => {
    if (hold && r.request().url().includes("/PANW.png")) await new Promise((ok) => setTimeout(ok, 3000));
    await r.fulfill({ contentType: "image/png", body: PNG });
  });
  await page.goto("./?t=NVDA");
  const head = page.locator(".sheet-head .tile");
  await expect(head.locator("img:not(.tile-pending)")).toBeVisible();
  hold = true;
  await page.evaluate(() => { const u = new URL(location.href); u.searchParams.set("t", "PANW"); history.pushState(null, "", u); dispatchEvent(new PopStateEvent("popstate")); });
  await expect(head.locator("b")).toHaveText("PANW");
  await expect(head).toHaveClass(/tile-mono/);
  await expect(head.locator("img:not(.tile-pending)")).toBeVisible({ timeout: 6000 });
});
