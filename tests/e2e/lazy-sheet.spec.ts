import { test, expect } from "./fixtures";

// 0155: the ticker sheet is its own chunk. While it's on the way, a shared link shows the sheet's frame (a dialog
// that Escape closes) and the sheet's data is already being fetched; if the chunk can't load, the app stays up.
const CHUNK = "**/assets/TickerSheet-*.js";

test("a shared link shows the sheet's frame while its chunk loads, with the data already requested", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route(CHUNK, async (r) => { await held; await r.continue(); });
  const tickerAsked = page.waitForRequest((q) => q.url().includes("/api/ticker/NVDA"));
  await page.goto("./?t=NVDA");
  const frame = page.locator('.sheet[aria-busy="true"]');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute("role", "dialog");
  await expect(frame.locator("h2")).toContainText(/NVIDIA/i);
  await tickerAsked; // started before the chunk arrived
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/[?&]t=/);
  release();
});

test("the sheet arrives once its chunk does", async ({ page }) => {
  await page.goto("./?t=NVDA");
  await expect(page.locator(".sheet .next-card")).toBeVisible();
  await expect(page.locator('.sheet[aria-busy="true"]')).toHaveCount(0);
});

test("a sheet chunk that fails to load leaves the app up with a reload, not a blank page", async ({ page }) => {
  await page.route(CHUNK, (r) => r.abort());
  await page.goto("./?t=NVDA");
  const sheet = page.locator(".sheet");
  await expect(sheet.locator(".notice-error")).toContainText(/didn't load/);
  await expect(sheet.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(page.locator(".brand")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page).not.toHaveURL(/[?&]t=/);
});
