import { test, expect } from "./fixtures";

// 0008: a report whose time of day nobody has announced is explained, not silently blank, and the glancer can
// find them all: the filter menu's "Time of day" row has a "Time TBD" option. In the November recording,
// Mon Nov 2 has two popular companies with no session (AES, AXON) among its reporters.
for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`"Time TBD" keeps only reports with no time of day, says so, and clears in one tap (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto("./?d=2026-11-02");
    const cell = page.locator(".cell", { hasText: /Nov\s*0?2/i }).first();
    await expect(cell.locator(".tbtn").first()).toBeVisible();
    const before = await cell.locator(".tbtn").count();
    // The cell's few tiles are its most popular reporters, none of them time-unknown.
    for (const n of await cell.locator(".tbtn").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""))) expect(n).not.toMatch(/time not announced/);

    const menuBtn = page.locator(".menu > .btn-box").first();
    await menuBtn.click();
    const pop = page.locator(".menu-pop");
    await expect(pop.getByTestId("time-chips")).toBeVisible();
    await page.screenshot({ path: `test-results/0008-menu-${vp.width}.png` });
    await pop.getByTestId("time-chips").getByRole("button", { name: "Time TBD" }).click();
    await expect(pop.getByTestId("time-chips").getByRole("button", { name: "Time TBD" })).toHaveAttribute("aria-pressed", "true");
    await menuBtn.click(); // closes the menu
    await expect(menuBtn).toContainText(/Time TBD · \d+/);

    await expect(cell.locator(".tbtn")).toHaveCount(2);
    const names = await cell.locator(".tbtn").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
    expect(names.length).toBe(2);
    // A blank-session tile's accessible name explains the missing phase in words.
    for (const n of names) expect(n).toMatch(/, time not announced, (upcoming|date not confirmed)$/);
    await page.screenshot({ path: `test-results/0008-month-${vp.width}.png` });

    // The drawer agrees and reaches the rest ("+N more reporting"), with the time-unknown group explained.
    await cell.click();
    const drawer = page.locator(".drawer[role=dialog]");
    await expect(drawer.getByTestId("day-count")).toHaveText(/^2 shown · \d+ in all$/);
    // Only the time-unknown group is open; the hidden rows sit folded under "+N more reporting".
    await expect(drawer.locator(".sess-head:visible")).toHaveCount(1);
    await expect(drawer.locator(".sess-head:visible")).toContainText("Time TBD · 2");
    await expect(drawer.getByTestId("tba-note")).toContainText(/We haven't found whether these companies report before the open, during market hours or after the close/);
    await expect(drawer.getByTestId("more-reporting")).toBeVisible();
    await page.screenshot({ path: `test-results/0008-drawer-${vp.width}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await drawer.getByRole("button", { name: "Close" }).click();

    // One tap back to every time of day.
    await menuBtn.click();
    await pop.getByTestId("time-chips").getByRole("button", { name: "Any time" }).click();
    await menuBtn.click(); // closes the menu
    await expect(menuBtn).not.toContainText("Time TBD");
    await expect(cell.locator(".tbtn")).toHaveCount(before);
  });
}

test("After close keeps only after-close tiles; the time filter survives a reload", async ({ page }) => {
  await page.goto("./?d=2026-11-02");
  await page.locator(".menu > .btn-box").first().click();
  await page.locator(".menu-pop").getByTestId("time-chips").getByRole("button", { name: "After close" }).click();
  await page.reload();
  await expect(page.locator(".menu > .btn-box").first()).toContainText("After close");
  const cell = page.locator(".cell", { hasText: /Nov\s*0?2/i }).first();
  await expect(cell.locator(".tbtn").first()).toBeVisible();
  for (const n of await cell.locator(".tbtn").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""))) expect(n).toMatch(/, after close/);
});
