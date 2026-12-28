// 0238: Street View's bar labelled buy as a percent and hold/sell as bare counts ("11% b | 13 | 11"), and clipped
// narrow segments at 390px. Now every label is a count with its rating, and a segment too narrow for its label
// shows none (the sentence below carries every number), never a clipped one.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const NVDA = JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8"));
const SPLITS = {
  KBH: { buy: 3, hold: 13, sell: 11 }, // KB Home on production, Dec 28
  TSLA: { buy: 24, hold: 20, sell: 1 }, // a one-analyst sell segment
  INTC: { buy: 6, hold: 38, sell: 1 },
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  for (const [sym, split] of Object.entries(SPLITS)) {
    test(`${sym}'s street bar: one unit, nothing clipped (${w}×${h})`, async ({ page }) => {
      await page.route(`**/api/ticker/${sym}`, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ...NVDA, symbol: sym, street: { ...NVDA.street, ...split } }) }));
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`./t/${sym}`);
      const bar = page.locator(".sheet .street-bar");
      await expect(bar).toBeVisible();
      await expect(page.locator(".sheet .street p")).toContainText(`${split.buy} buy · ${split.hold} hold · ${split.sell} sell`);
      const segs = await bar.locator("span").evaluateAll((els) => els.map((e) => ({ text: (e as HTMLElement).innerText.trim(), clip: e.scrollWidth > e.clientWidth, title: e.getAttribute("title") })));
      expect(segs).toHaveLength(3);
      for (const s of segs) {
        expect(s.clip, `${sym} segment "${s.text}" clips`).toBe(false);
        expect(s.text).toMatch(/^(\d+ (buy|hold|sell))?$/);
      }
      expect(segs.map((s) => s.text).join(" ")).not.toContain("%");
      // The wide hold segment always has room for its label.
      if (sym !== "TSLA") expect(segs[1].text).toBe(`${split.hold} hold`);
      // A one-analyst segment can't hold "1 sell": it is measured, marked and left unlabelled, not clipped.
      if (sym === "TSLA" || sym === "INTC") {
        await expect(bar.locator(".sb-sell")).toHaveAttribute("data-fit", "0");
        await expect(bar.locator(".sb-sell")).toHaveAttribute("title", "1 analyst rates it sell");
      }
      await page.locator(".sheet .street").screenshot({ path: test.info().outputPath(`street-${sym}-${w}.png`) });
    });
  }
}

// Every shown label reads at ≥ 4.5:1 on its segment in both themes (white on the dark theme's light green was ~2:1).
for (const theme of ["light", "dark"] as const) {
  test(`street bar labels pass 4.5:1 in ${theme}`, async ({ page }) => {
    await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ...NVDA, symbol: "KBH", street: { ...NVDA.street, buy: 12, hold: 13, sell: 11 } }) }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("./t/KBH");
    await expect(page.locator(".sheet .street-bar .sb-hold")).toHaveText("13 hold");
    const ratios = await page.locator(".sheet .street-bar span").evaluateAll((els) => els.map((el) => {
      const rgb = (s: string) => s.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const fg = lum(rgb(getComputedStyle(el.querySelector("b") ?? el).color)), bg = lum(rgb(getComputedStyle(el).backgroundColor));
      return { text: (el as HTMLElement).innerText.trim(), ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
    }));
    expect(ratios.map((r) => r.text)).toEqual(["12 buy", "13 hold", "11 sell"]);
    for (const r of ratios) expect(r.ratio, `${r.text} (${theme})`).toBeGreaterThanOrEqual(4.5);
  });
}

// A rating nobody gives draws no sliver of colour.
test("a zero-count segment takes no width", async ({ page }) => {
  await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ...NVDA, symbol: "KBH", street: { ...NVDA.street, buy: 40, hold: 0, sell: 1 } }) }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./t/KBH");
  await expect(page.locator(".sheet .street-bar .sb-buy")).toHaveText("40 buy");
  expect(await page.locator(".sheet .street-bar .sb-hold").evaluate((e) => e.getBoundingClientRect().width)).toBe(0);
});
