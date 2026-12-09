// 0005: accessibility pass. axe-core finds no serious or critical violations on the calendar, an open
// ticker sheet, Compass and Retrace in both themes, and the month grid works from the keyboard alone:
// arrow keys move between days, Enter opens a day, Tab reaches a company, and focus comes back on close.
import { expect, test } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

// `preload: false`: axe would otherwise re-fetch the Google Fonts stylesheet, which the CSP blocks.
const serious = async (page: Page) => {
  const r = await new AxeBuilder({ page }).options({ preload: false } as Record<string, unknown>).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${(n.any[0] ?? n.all[0] ?? n.none[0])?.message ?? v.help})`));
};

const SURFACES = [
  { name: "the calendar", path: "./", sheet: false },
  { name: "an open ticker sheet", path: "./", sheet: true },
  { name: "Compass", path: "./compass", sheet: false },
  { name: "Retrace", path: "./retrace", sheet: false },
];

for (const theme of ["light", "dark"] as const) {
  for (const s of SURFACES) {
    test(`axe: no serious or critical violations on ${s.name} (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto(s.path);
      await page.waitForLoadState("networkidle");
      if (s.path === "./") await expect(page.locator(".tbtn").first()).toBeVisible();
      if (s.sheet) {
        await page.locator(".tbtn").first().click();
        await expect(page.locator(".sheet h2")).toBeVisible();
        await page.waitForLoadState("networkidle");
      }
      expect(await serious(page)).toEqual([]);
    });
  }
}

test("the month grid works from the keyboard: arrows between days, Enter opens, focus returns", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".tbtn").first()).toBeVisible();
  const desktop = (page.viewportSize()?.width ?? 0) > 760;
  const days = page.locator(".grid.month .cell-day:visible");
  const dayOf = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.day ?? "");

  // The next trading day (Mon Nov 2) is a real button with a name that says what's inside.
  const first = page.locator(".cell.next .cell-day");
  await expect(first).toHaveAccessibleName(/Nov 02.*\d+ reporting/i);
  await first.focus();
  expect(await dayOf()).toBe("2026-11-02");

  await page.keyboard.press("ArrowRight");
  expect(await dayOf()).toBe("2026-11-03");
  await page.keyboard.press("ArrowLeft");
  expect(await dayOf()).toBe("2026-11-02");
  // Down is a week later on the desktop grid; on the phone agenda it's the next row.
  await page.keyboard.press("ArrowDown");
  expect(await dayOf()).toBe(desktop ? "2026-11-09" : "2026-11-03");
  await page.keyboard.press("ArrowUp");
  expect(await dayOf()).toBe("2026-11-02");
  // Home/End jump to the ends without scrolling the page; arrows don't leave the grid at its edges.
  await page.locator('.cell-day[data-day="2026-11-10"]').focus();
  const y = await page.evaluate(() => scrollY);
  await page.keyboard.press("ArrowRight");
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await page.keyboard.press("Home");
  const firstDay = await days.first().getAttribute("data-day");
  expect(await dayOf()).toBe(firstDay);
  await page.keyboard.press(desktop ? "ArrowUp" : "ArrowLeft");
  expect(await dayOf()).toBe(firstDay);
  await page.keyboard.press("End");
  expect(await dayOf()).toBe(await days.last().getAttribute("data-day"));

  // Enter opens the day; Escape closes it and focus comes back to the same day.
  await page.locator('.cell-day[data-day="2026-11-03"]').focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: /Earnings on/ });
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  expect(await dayOf()).toBe("2026-11-03");

  // A mouse click on the cell's body opens it too, and closing returns focus to that day.
  await page.locator('.cell.open:has(.cell-day[data-day="2026-11-04"])').click({ position: { x: 4, y: 4 } });
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  expect(await dayOf()).toBe("2026-11-04");
  await page.locator('.cell-day[data-day="2026-11-03"]').focus();

  // Tab from the day reaches its first company; Enter opens the sheet; Escape returns focus to the tile.
  await page.keyboard.press("Tab");
  const tile = await page.evaluate(() => document.activeElement?.className ?? "");
  expect(tile).toMatch(/\btbtn\b/);
  const tileName = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
  await page.keyboard.press("Enter");
  await expect(page.locator(".sheet h2")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".sheet")).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "")).toBe(tileName);
});

test("a day cell is not a button wrapped around buttons, and tiles name their ticker", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".tbtn").first()).toBeVisible();
  await expect(page.locator(".cell[role=button]")).toHaveCount(0);
  // An empty day still takes arrow-key focus but says it has nothing to open.
  const days = await page.locator(".grid.month .cell-day").evaluateAll((els) => els.map((b) => [b.getAttribute("aria-disabled"), b.getAttribute("tabindex")]));
  expect(days.length).toBeGreaterThan(19);
  for (const [dis, tab] of days) expect(tab).toBe(dis === "true" ? "-1" : "0");
  // A modified arrow (Alt+Left is the browser's Back) is left alone.
  await page.locator(".cell.next .cell-day").focus();
  await page.keyboard.press("Alt+ArrowRight");
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.day)).toBe("2026-11-02");
  // The tile's visible ticker is part of its accessible name (WCAG 2.5.3 label in name).
  await page.getByRole("button", { name: /show tickers/i }).click();
  const t = page.locator(".tbtn").first();
  const sym = (await t.locator(".tile b").textContent())!.trim();
  await expect(t).toHaveAccessibleName(new RegExp(`, ${sym}, `));
});
