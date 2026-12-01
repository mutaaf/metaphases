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

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }])
test(`a shared link to next month's day loads that month (Dec 8, ${size.width}px)`, async ({ page }) => {
  await page.setViewportSize(size);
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

// Review of 0130: a sender who used the month arrows shares ?d=<1st of month>&day=<a later day>. A recipient who
// reads the calendar by week would get the 1st's week and "Not on screen"; the day's own week loads instead.
test("a week-view recipient of a link whose ?d= is another week sees the shared day", async ({ page }) => {
  await page.addInitScript(() => { try { const k = "metaphases:v1"; const cur = JSON.parse(localStorage.getItem(k) || "{}"); localStorage.setItem(k, JSON.stringify({ ...cur, prefs: { ...(cur.prefs || {}), view: "week" } })); } catch {} });
  await page.goto("./?d=2026-11-01&day=2026-11-18");
  const drawer = page.locator(".drawer[role=dialog]");
  await expect(drawer.locator("h2")).toContainText("November 18");
  await expect(drawer.locator(".erow").first()).toBeVisible();
  await expect(drawer).not.toContainText(/Not on screen|isn't in the range/i);
  await expect(page).toHaveURL(/[?&]d=2026-11-18/);
});

test("a day already on screen doesn't move the calendar (a padding day from next month stays on this month)", async ({ page }) => {
  await page.goto("./?day=2026-12-03");
  await expect(page.locator(".page-head h1")).toContainText("November");
  await expect(page).not.toHaveURL(/[?&]d=/);
});
