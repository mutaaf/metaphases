import { test, expect } from "./fixtures";

// 0009: every day has its own share link, /d/YYYY-MM-DD. It opens that day's drawer, the drawer has a
// "Share this day" button (≥ 40px), and a link whose date isn't real gets plain words, never a 404.

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`/d/2026-11-04 opens Nov 4's drawer, and "Share this day" copies that link (${size.width}px)`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize(size);
    await page.goto("./d/2026-11-04");
    const drawer = page.locator(".drawer[role=dialog]");
    await expect(drawer.locator("h2")).toContainText("November 4");
    await expect(drawer.locator(".erow").first()).toBeVisible();
    await expect(page).toHaveURL(/\/metaphases\/\?day=2026-11-04$/);
    await expect(page.locator(".lens-scrim")).toHaveCount(0); // a shared link never opens the picker
    const btn = drawer.getByRole("button", { name: "Share this day" });
    const box = (await btn.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
    // The header's buttons all stay on screen, with no horizontal scroll.
    const close = (await drawer.getByRole("button", { name: "Close" }).boundingBox())!;
    // 16px gutter (LESSONS 2026-11-13): the close button never sits flush to the screen edge.
    expect(close.x + close.width).toBeLessThanOrEqual(size.width - 12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // Force the clipboard path (a touch phone opens the native share sheet instead).
    await page.evaluate(() => { (navigator as { share?: unknown }).share = undefined; });
    await btn.click();
    await expect(drawer.getByRole("status")).toContainText("Link copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/metaphases\/d\/2026-11-04$/);
    await page.screenshot({ path: `test-results/0009-share-day-${size.width}.png` });
  });
}

test("/d/ keeps the link's other query parameters", async ({ page }) => {
  await page.goto("./d/2026-11-04?ref=x");
  await expect(page.locator(".drawer[role=dialog] h2")).toContainText("November 4");
  await expect(page).toHaveURL(/\?ref=x&day=2026-11-04$/);
});

test("/d/ to another month's day moves the calendar there (Oct 15)", async ({ page }) => {
  await page.goto("./d/2026-10-15");
  await expect(page.locator(".drawer[role=dialog] h2")).toContainText("October 15");
  await expect(page.locator(".page-head h1")).toContainText("October");
});

test("a /d/ link whose date isn't real says so in plain words and links to the calendar", async ({ page }) => {
  await page.goto("./d/2026-13-45");
  const bad = page.getByTestId("bad-day");
  await expect(bad.locator("h1")).toHaveText("That date isn't on the calendar");
  await expect(page.locator(".drawer[role=dialog]")).toHaveCount(0);
  await expect(page).toHaveTitle(/That date isn't on the calendar/);
  await page.screenshot({ path: "test-results/0009-bad-day.png" });
  await bad.getByRole("link", { name: "Open the calendar" }).click();
  await expect(page.locator(".page-head h1")).toContainText("November");
});
