// 0142: a surprise under half a percent read "BEAT +0%" in green (RY $2.94 → $2.95 on Dec 3). The fixtures have
// the same shape: RTX Oct 20 ($+0.35%, revenue +2.6%), GPC/MSCI the same day (−0.24%, −0.20%), PNC/USB/SCHW Oct 15.
// Each reads "in line" in a neutral chip; no "+0%" or "-0%" appears in any drawer.
import { expect, test } from "./fixtures";

const SIGNED_ZERO = /[+\-−]0%/;

test("phone: RTX's one-third-of-a-percent beat reads 'in line', neutral, and no drawer says ±0%", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?d=2026-10-20&day=2026-10-20");
  const dlg = page.locator("[role=dialog]");
  const rtx = dlg.locator(".erow", { hasText: "RTX" }).first();
  await expect(rtx.locator("[data-testid=res-inline]")).toHaveText(/in line/i);
  await expect(rtx.locator(".chip.res-beat, .chip.res-miss, .chip.res-mixed")).toHaveCount(0);
  await expect(rtx.locator("[data-testid=res-inline]")).toHaveAttribute("title", /\+0\.35%.*above its forecast/);
  for (const s of ["GPC", "MSCI"]) await expect(dlg.locator(".erow", { hasText: s }).first().locator("[data-testid=res-inline]")).toBeVisible();
  // ±0.5% and up keeps its verdict and percent.
  await expect(dlg.locator(".chip.res-beat, .chip.res-miss, .chip.res-mixed").first()).toHaveText(/[+-][1-9]\d*%/);
  expect(await dlg.innerText()).not.toMatch(SIGNED_ZERO);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/0142-drawer-390.png" });
});

test("every past drawer in the fixtures is free of ±0%", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const d of ["2026-10-13", "2026-10-15", "2026-10-21", "2026-10-22", "2026-10-26"]) {
    await page.goto(`./?d=${d}&day=${d}`);
    const dlg = page.locator("[role=dialog]");
    await expect(dlg.locator(".erow").first()).toBeVisible();
    await expect(dlg.locator("[data-testid=res-inline]").first()).toBeVisible();
    expect(await dlg.innerText(), d).not.toMatch(SIGNED_ZERO);
  }
});

test("desktop: the same chip", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./?d=2026-10-20&day=2026-10-20");
  const rtx = page.locator("[role=dialog] .erow", { hasText: "RTX" }).first();
  await expect(rtx.locator("[data-testid=res-inline]")).toHaveText(/in line/i);
  await page.screenshot({ path: "test-results/0142-drawer-1440.png" });
});
