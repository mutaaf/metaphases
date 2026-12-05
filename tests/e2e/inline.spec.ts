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

test("an in-line EPS still says when revenue missed or beat, in words a phone shows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?d=2026-10-15&day=2026-10-15");
  // PNC: EPS +0.03%, revenue 1.8% under its forecast (graded "mixed" in the counts).
  const pnc = page.locator("[role=dialog] .erow", { hasText: "PNC" }).first();
  await expect(pnc.locator("[data-testid=res-inline]")).toHaveText(/in line/i);
  await expect(pnc.locator("[data-testid=inline-rev]")).toHaveText(/revenue below forecast/i);
  await page.goto("./?d=2026-10-20&day=2026-10-20");
  const rtx = page.locator("[role=dialog] .erow", { hasText: "RTX" }).first();
  await expect(rtx.locator("[data-testid=inline-rev]")).toHaveText(/revenue above forecast/i);
  const fits = await rtx.evaluate((el) => { const b = el.getBoundingClientRect(); return Math.max(...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right)) <= b.right + 1; });
  expect(fits).toBe(true);
});

test("the week view and month tile don't colour an in-line report as a beat", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => { try { const k = "metaphases:v1"; const cur = JSON.parse(localStorage.getItem(k) || "{}"); if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(k, JSON.stringify({ ...cur, prefs: { ...(cur.prefs || {}), view: "week" } })); } } catch {} });
  await page.goto("./?d=2026-10-20");
  const w = page.locator(".wrow", { hasText: "RTX" }).first();
  await expect(w).toHaveClass(/res-inline/);
  await expect(w).not.toHaveClass(/res-beat/);
  await page.evaluate(() => { const k = "metaphases:v1"; const cur = JSON.parse(localStorage.getItem(k) || "{}"); localStorage.setItem(k, JSON.stringify({ ...cur, prefs: { ...cur.prefs, view: "month" } })); });
  await page.goto("./?d=2026-10-20");
  const tb = page.locator(".tbtn[title*='(RTX)']").first();
  await expect(tb).toHaveClass(/res-inline/);
  await expect(tb).toHaveAttribute("aria-label", /in line/);
});

for (const theme of ["light", "dark"] as const) {
  test(`the in-line chip passes 4.5:1 in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("./?d=2026-10-20&day=2026-10-20");
    const chip = page.locator("[role=dialog] [data-testid=res-inline]").first();
    await expect(chip).toBeVisible();
    const ratio = await chip.evaluate((el) => {
      const rgb = (s: string) => s.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const fg = lum(rgb(getComputedStyle(el).color)), bg = lum(rgb(getComputedStyle(el).backgroundColor));
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}
