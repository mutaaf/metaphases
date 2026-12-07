// 0145: the BEAT / MIXED / MISS chips (drawer) and the legend's link chips read at ≥ 4.5:1 in both themes,
// measured from computed styles on the rendered page, not from the token values.
import { expect, test } from "./fixtures";
import type { Locator } from "@playwright/test";

const ratioOf = (loc: Locator) => loc.evaluate((el) => {
  const rgb = (s: string) => s.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  const lum = ([r, g, b]: number[]) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fg = lum(rgb(getComputedStyle(el).color)), bg = lum(rgb(getComputedStyle(el).backgroundColor));
  return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
});

for (const theme of ["light", "dark"] as const) {
  test(`the result chips and legend chips pass 4.5:1 in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    const seen = new Set<string>();
    for (const d of ["2026-10-20", "2026-10-21", "2026-10-22", "2026-10-15"]) {
      await page.goto(`./?d=${d}&day=${d}`);
      const dlg = page.locator("[role=dialog]");
      await expect(dlg.locator(".erow").first()).toBeVisible();
      for (const res of ["beat", "mixed", "miss"]) {
        const chips = dlg.locator(`.chip.res-${res}`);
        const n = Math.min(await chips.count(), 3);
        for (let i = 0; i < n; i++) {
          expect(await ratioOf(chips.nth(i)), `${d} ${res} chip (${theme})`).toBeGreaterThanOrEqual(4.5);
          seen.add(res);
        }
      }
    }
    expect([...seen].sort()).toEqual(["beat", "miss", "mixed"]);
    await page.goto("./?d=2026-10-22&day=2026-10-22");
    await page.screenshot({ path: test.info().outputPath(`0145-drawer-390-${theme}.png`) });

    await page.goto("./?d=2026-10-20");
    for (const res of ["beat", "mixed", "miss"]) {
      const lk = page.locator(`.lk.res-${res}`).first();
      await lk.scrollIntoViewIfNeeded();
      expect(await ratioOf(lk), `legend ${res} (${theme})`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test("desktop: the drawer's chips at 1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./?d=2026-10-22&day=2026-10-22");
  await expect(page.locator("[role=dialog] .chip.res-beat").first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("0145-drawer-1440.png") });
});
