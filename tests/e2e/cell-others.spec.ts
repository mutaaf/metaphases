import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";

// 0122: a month or week cell with none of the filter's companies, on a day others report, shows how many
// ("+2 others"), the same count its drawer gives. "None of the companies we follow" is only for days with no rows.
const nov = JSON.parse(readFileSync(new URL("../fixtures/calendar-2026-11.json", import.meta.url), "utf8"));
// Nov 13 is empty in the recording; two companies outside "Most popular" (t: 0) report that day here.
const withOthers = {
  ...nov,
  events: [...nov.events, ...["ALSN", "BCC"].map((s) => ({ ...nov.events.find((e: { s: string }) => e.s === s), d: "2026-11-13", h: "bmo" }))],
};
const serveNov13 = async (page: import("@playwright/test").Page) => {
  await page.route("**/api/calendar**", (r) => {
    const to = new URL(r.request().url()).searchParams.get("to") ?? "";
    return to < "2026-11-07" ? r.fallback() : r.fulfill({ contentType: "application/json", body: JSON.stringify(withOthers) });
  });
};

for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`month cell: 0 popular and 2 others reads "+2 others", never "none", and its drawer agrees (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await serveNov13(page);
    await page.goto("./?d=2026-11-13");
    const cell = page.locator(".cell", { hasText: /Nov\s*13/i }).first();
    await expect(cell.getByTestId("cell-others")).toHaveText(/^\+2\s*others$/i);
    await expect(cell.locator(".empty-none")).toHaveCount(0);
    await expect(cell).not.toContainText("companies we follow");
    await cell.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/0122-month-${vp.width}.png` });
    await cell.click();
    const drawer = page.locator(".drawer[role=dialog]");
    await expect(drawer.getByTestId("day-count")).toHaveText("0 popular · 2 in all");
    await expect(drawer.locator(".drawer-empty")).toContainText("2 other companies do");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("recorded October: Oct 7 (0 popular, 1 in all) reads +1 other, and every 'none' cell is a day with no rows", async ({ page }) => {
  await page.goto("./?d=2026-10-15");
  const oct = JSON.parse(readFileSync(new URL("../fixtures/calendar-2026-10.json", import.meta.url), "utf8"));
  const days = new Set<string>(oct.events.filter((e: { c?: string; od?: boolean }) => !e.c && !e.od).map((e: { d: string }) => e.d));
  const cell7 = page.locator(".cell", { hasText: /Oct\s*07/i }).first();
  await expect(cell7.getByTestId("cell-others")).toHaveText(/^\+1\s*other$/i);
  await cell7.click();
  await expect(page.locator(".drawer[role=dialog] .drawer-empty")).toContainText("One other company does");
  await page.locator(".drawer[role=dialog]").getByRole("button", { name: "Close" }).click();
  const none = page.locator(".cell:not(.out)", { has: page.locator(".empty-none") });
  await expect(none.first()).toBeVisible();
  for (const label of await none.locator(".cell-date b").allTextContents()) {
    expect(days.has(`2026-10-${label.trim()}`), `Oct ${label} says none but has rows`).toBe(false);
  }
});

test("week column: 0 popular and 2 others reads +2 others and opens that day's view with them listed", async ({ page }) => {
  await page.addInitScript(() => { try { const k = "metaphases:v1"; const cur = JSON.parse(localStorage.getItem(k) || "{}"); localStorage.setItem(k, JSON.stringify({ ...cur, prefs: { ...(cur.prefs || {}), view: "week" } })); } catch {} });
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveNov13(page);
  await page.goto("./?d=2026-11-13");
  const col = page.locator(".wcol", { hasText: /Nov\s*13/i });
  await expect(col.getByTestId("cell-others")).toHaveText(/^\+2\s*others$/i);
  await expect(col.locator(".empty-none")).toHaveCount(0);
  await page.screenshot({ path: "test-results/0122-week-1440.png" });
  await col.getByRole("button", { name: /2 other companies report/ }).click();
  const more = page.locator(".dayview").getByTestId("more-reporting");
  await expect(more.locator("summary")).toHaveText("+2 more reporting");
});
