import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0198: a day the feed refused that has nothing on it (a quiet holiday day: no copy, no company date) reads "Loading…"
// while the calendar's quiet re-reads are coming, never the failed-day banner and never "no reports". If the client's
// last re-read (`_r=2`) still can't load it, the worker says "Couldn't load" and the day says "Didn't load" (0026).
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");
const DAY = "2026-11-04";

const answers = () => {
  const base = JSON.parse(fx("calendar-2026-11.json"));
  base.warnings = [];
  const cold = { ...base, events: base.events.filter((e: { d: string }) => e.d !== DAY), loadingDays: [DAY], uncheckedDays: [DAY] };
  const failed = { ...cold, loadingDays: undefined, uncheckedDays: undefined, warnings: [`Couldn't load ${DAY} — showing the rest.`] };
  return { base, cold, failed };
};

test("a refused, empty day reads Loading…, not failed, then fills in on a quiet re-read", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-31T15:00:00-04:00") });
  const { base, cold } = answers();
  const reads: string[] = [];
  await page.route("**/api/calendar**", (r) => {
    const u = r.request().url();
    reads.push(u);
    // The first read and the first re-read are refused for Wednesday; the second re-read loads it.
    r.fulfill({ contentType: "application/json", body: JSON.stringify(/[?&]_r=2/.test(u) ? base : cold) });
  });
  await page.goto("./?d=2026-11-02");
  await page.getByRole("button", { name: "week view" }).click();
  const wed = page.locator(".wcol").nth(2);
  await expect(wed.getByTestId("day-loading")).toHaveText("Loading…");
  await expect(wed.locator(".unknown-tag", { hasText: "Didn't load" })).toHaveCount(0);
  await expect(wed.locator(".cell-count")).toHaveCount(0); // never "0"
  await expect(page.locator(".notice", { hasText: "busy" })).toHaveCount(0);
  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await wed.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`loading-day-week-${w}.png`) });
  }
  // The drawer for that day says loading too, never "none".
  await page.goto(`./?d=2026-11-02&day=${DAY}`);
  const drawer = page.locator(".drawer[role=dialog]");
  await expect(drawer).toContainText("Loading");
  await expect(drawer).not.toContainText("didn't load");
  await page.keyboard.press("Escape");

  const sent = (n: number) => reads.some((u) => u.includes(`_r=${n}`));
  for (let t = 0; t < 30 && !sent(2); t++) { await page.clock.runFor(2_000); await page.waitForTimeout(20); }
  expect(sent(1) && sent(2)).toBe(true);
  // Wednesday's reports arrived with the re-read: rows, a count, no loading tag.
  await expect(page.locator(".wcol").nth(2).locator(".wrow").first()).toBeVisible();
  await expect(page.locator(".wcol").nth(2).locator(".cell-count")).toBeVisible();
  await expect(page.getByTestId("day-loading")).toHaveCount(0);
});

test("a day still refused on the last re-read says Didn't load (0026)", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-31T15:00:00-04:00") });
  const { cold, failed } = answers();
  const reads: string[] = [];
  await page.route("**/api/calendar**", (r) => {
    const u = r.request().url();
    reads.push(u);
    r.fulfill({ contentType: "application/json", body: JSON.stringify(/[?&]_r=2/.test(u) ? failed : cold) });
  });
  await page.goto("./?d=2026-11-02");
  await page.getByRole("button", { name: "week view" }).click();
  const wed = page.locator(".wcol").nth(2);
  await expect(wed.getByTestId("day-loading")).toBeVisible();
  const sent = (n: number) => reads.some((u) => u.includes(`_r=${n}`));
  for (let t = 0; t < 30 && !sent(2); t++) { await page.clock.runFor(2_000); await page.waitForTimeout(20); }
  await expect(wed.locator(".unknown-tag", { hasText: "Didn't load" })).toBeVisible();
  await expect(wed.getByTestId("day-loading")).toHaveCount(0);
  await expect(page.locator(".notice", { hasText: "didn't load yet" })).toBeVisible();
  for (let t = 0; t < 10; t++) { await page.clock.runFor(5_000); await page.waitForTimeout(20); }
  expect(sent(3)).toBe(false); // bounded
});

test("month view: the refused day's cell reads Loading…", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-31T15:00:00-04:00") });
  const { cold } = answers();
  await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cold) }));
  await page.goto("./?d=2026-11-02");
  await page.getByRole("button", { name: "month view" }).click();
  const cell = page.locator(".cell", { has: page.locator(`.cell-day[data-day='${DAY}']`) });
  await expect(cell.getByTestId("day-loading")).toBeVisible();
  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await cell.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`loading-day-month-${w}.png`) });
  }
});

test("review: a re-read that errors never leaves the day Loading… for good; it says Didn't load, with Try again", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-31T15:00:00-04:00") });
  const { cold } = answers();
  const reads: string[] = [];
  await page.route("**/api/calendar**", (r) => {
    const u = r.request().url();
    reads.push(u);
    if (/[?&]_r=/.test(u)) return r.fulfill({ status: 500, body: "down" });
    r.fulfill({ contentType: "application/json", body: JSON.stringify(cold) });
  });
  await page.goto("./?d=2026-11-02");
  await page.getByRole("button", { name: "week view" }).click();
  const wed = page.locator(".wcol").nth(2);
  await expect(wed.getByTestId("day-loading")).toBeVisible();
  // A loading day isn't a Nasdaq comparison.
  await expect(page.locator(".notice", { hasText: "Still comparing" })).toHaveCount(0);
  for (let t = 0; t < 30 && !reads.some((u) => u.includes("_r=1")); t++) { await page.clock.runFor(2_000); await page.waitForTimeout(20); }
  await expect(wed.locator(".unknown-tag", { hasText: "Didn't load" })).toBeVisible();
  await expect(wed.getByTestId("day-loading")).toHaveCount(0);
  await expect(page.locator(".notice", { hasText: "didn't load yet" }).getByRole("button", { name: "Try again" })).toBeVisible();
});
