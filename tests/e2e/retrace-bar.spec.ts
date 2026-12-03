// 0054: Retrace's "month in one bar" never clips a count, and its labels read at ≥ 4.5:1 in both themes.
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

// Contrast of each legend label against the colour actually behind it (nearest opaque ancestor), and
// whether each label sits wholly inside its card.
const legendReport = (page: Page) => page.evaluate(() => {
  const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
  const lum = ([r, g, b]: number[]) => {
    const c = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const bgOf = (el: Element | null): number[] => {
    for (; el; el = el.parentElement) {
      const c = rgb(getComputedStyle(el).backgroundColor);
      if (c.length >= 3 && (c.length < 4 || c[3] === 1)) return c;
    }
    return [255, 255, 255];
  };
  const card = document.querySelector(".big-legend")!.closest(".card")!.getBoundingClientRect();
  const labels = [...document.querySelectorAll<HTMLElement>(".big-legend [data-res]")];
  return {
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    stripText: document.querySelector(".big-strip")?.textContent ?? null,
    segments: [...document.querySelectorAll<HTMLElement>(".big-strip span")].map((s) => s.getBoundingClientRect().width),
    labels: labels.map((el) => {
      const a = lum(rgb(getComputedStyle(el).color)), bg = bgOf(el), b = lum(bg);
      const r = el.getBoundingClientRect();
      return {
        text: el.innerText.trim().toLowerCase(),
        inside: r.left >= card.left && r.right <= card.right,
        overflow: el.scrollWidth - el.clientWidth,
        bg: bg.slice(0, 3).join(","),
        ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      };
    }),
  };
});

// Paper (the card) in each theme, so the dark run proves the dark theme really applied.
const PAPER = { light: "245,243,238", dark: "21,23,29" };

for (const scheme of ["light", "dark"] as const) {
  test(`the month bar's counts are whole and legible (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("./retrace");
    await expect(page.locator(".big-strip")).toBeVisible();
    await expect(page.locator(".big-legend [data-res]")).toHaveCount(3);
    const r = await legendReport(page);
    // The segments are pure colour: no text inside them to clip.
    expect(r.stripText?.trim()).toBe("");
    expect(r.pageOverflow).toBeLessThanOrEqual(0);
    expect(r.labels.map((l) => l.text.replace(/^\d+\s+/, ""))).toEqual(["beat", "mixed", "miss"]);
    for (const l of r.labels) {
      expect(l.text).toMatch(/^\d+\s+(beat|mixed|miss)$/);
      expect(l.inside, l.text).toBe(true);
      expect(l.overflow, l.text).toBeLessThanOrEqual(0);
      expect(l.bg, `${l.text} background`).toBe(PAPER[scheme]);
      expect(l.ratio, `${l.text} contrast`).toBeGreaterThanOrEqual(4.5);
    }
    await page.locator(".big-strip").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`retrace-bar-${scheme}.png`) });
  });
}

// Synthetic October with an exact split: beat = EPS and revenue over, miss = both under, mixed = one each.
const october = (split: { beat: number; mixed: number; miss: number }) => {
  const days = Array.from({ length: 31 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`)
    .filter((d) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w > 0 && w < 6; });
  const kinds = [...Array(split.beat).fill("beat"), ...Array(split.mixed).fill("mixed"), ...Array(split.miss).fill("miss")];
  return kinds.map((k, i) => ({
    s: `Q${String(i).padStart(3, "0")}`, d: days[i % days.length], h: "amc", q: 3, y: 2026, t: 1,
    eE: 1, eA: k === "miss" ? 0.8 : 1.2, rE: 100e6, rA: k === "beat" ? 110e6 : 90e6,
  }));
};

for (const split of [{ beat: 122, mixed: 46, miss: 25 }, { beat: 190, mixed: 2, miss: 1 }]) {
  test(`a ${split.beat}/${split.mixed}/${split.miss} month shows every count in full`, async ({ page }) => {
    const all = october(split);
    await page.route("**/api/calendar**", (r) => {
      const u = new URL(r.request().url());
      const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
      const events = all.filter((e) => e.d >= from && e.d <= to);
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ from, to, events, asOf: "2026-10-31T19:00:00Z", warnings: [] }) });
    });
    await page.goto("./retrace");
    await expect(page.locator(".big-legend")).toHaveText(`${split.beat} beat${split.mixed} mixed${split.miss} miss`, { ignoreCase: true });
    const r = await legendReport(page);
    expect(r.pageOverflow).toBeLessThanOrEqual(0);
    expect(r.segments).toHaveLength(3);
    for (const w of r.segments) expect(w).toBeGreaterThanOrEqual(3);
    for (const l of r.labels) { expect(l.inside, l.text).toBe(true); expect(l.overflow, l.text).toBeLessThanOrEqual(0); }
    await expect(page.locator(".big-legend [data-res='miss']")).toBeVisible();
  });
}

test("the legend is a real list for screen readers, and the bar itself is decoration", async ({ page }) => {
  await page.goto("./retrace");
  await expect(page.locator(".big-strip")).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("list", { name: /in one bar/i }).getByRole("listitem")).toHaveCount(3);
});
