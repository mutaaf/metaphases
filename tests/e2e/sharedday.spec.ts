import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0130: a shared ?day= link opens that day, whatever month is on screen. The clock is frozen on Sat Oct 31,
// so the calendar would open on November; a link to an October or December day must move the calendar
// there and list that day's rows, never "Not on screen".
const nov = JSON.parse(readFileSync(new URL("../fixtures/calendar-2026-11.json", import.meta.url), "utf8"));

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`a shared link to last month's day opens it (Oct 15, ${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("./?day=2026-10-15");
    const drawer = page.locator(".drawer[role=dialog]");
    await expect(drawer.locator("h2")).toContainText("October 15");
    await expect(drawer.getByTestId("day-count")).toHaveText("8 popular · 12 in all");
    await expect(drawer.locator(".erow").first()).toBeVisible();
    await expect(drawer).not.toContainText(/Not on screen|isn't in the range/i);
    await expect(page.locator(".page-head h1")).toContainText("October");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/0130-oct15-${size.width}.png` });
    // Closing the drawer keeps the shared day's month on screen, and "today" still comes back.
    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(page.locator(".page-head h1")).toContainText("October");
    await expect(page).toHaveURL(/[?&]d=2026-10-15/);
    await expect(page).not.toHaveURL(/[?&]day=/);
    await page.getByTitle("Jump to today").click();
    await expect(page.locator(".page-head h1")).toContainText("November");
  });
}

test("a shared link to next month's day loads that month (Dec 8)", async ({ page }) => {
  const asked: string[] = [];
  await page.route("**/api/calendar**", (r) => {
    const u = new URL(r.request().url());
    const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
    asked.push(`${from}..${to}`);
    if (to < "2026-12-07") return r.fallback();
    // A December range: November's recorded rows for Nov 4, moved to Tue Dec 8.
    const events = nov.events.filter((e: { d: string }) => e.d === "2026-11-04").map((e: object) => ({ ...e, d: "2026-12-08" }));
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ ...nov, from, to, events, warnings: [] }) });
  });
  await page.goto("./?day=2026-12-08");
  const drawer = page.locator(".drawer[role=dialog]");
  await expect(drawer.locator("h2")).toContainText("December 8");
  await expect(drawer.locator(".erow").first()).toBeVisible();
  await expect(drawer).not.toContainText(/Not on screen|isn't in the range/i);
  await expect(page.locator(".page-head h1")).toContainText("December");
  expect(asked.some((r) => { const [f, t] = r.split(".."); return f <= "2026-12-08" && "2026-12-08" <= t; })).toBe(true);
});

test("a shared link to a day this month still opens on this month (Nov 4)", async ({ page }) => {
  await page.goto("./?day=2026-11-04");
  await expect(page.locator(".drawer[role=dialog] .erow").first()).toBeVisible();
  await expect(page.locator(".page-head h1")).toContainText("November");
});

test("an invalid ?day= opens nothing and moves nothing", async ({ page }) => {
  await page.goto("./?day=2026-13-45");
  await expect(page.locator(".page-head h1")).toContainText("November");
  await expect(page.locator(".drawer[role=dialog]")).toHaveCount(0);
});
