import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 0145: the BEAT / MIXED / MISS chips carry the calendar's verdict in ~10px mono capitals, so their ink must
// read at 4.5:1 on the chip's tint, and the same ink must read on paper (.pos, .neg, Market Mood, grades).
const css = readFileSync(new URL("../../src/styles/base.css", import.meta.url), "utf8");

const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
const light = tokens(css.slice(css.indexOf(":root {"), css.indexOf("@media (prefers-color-scheme: dark)")));
const dark = tokens(css.slice(css.indexOf(':root[data-theme="dark"]')));
const darkMedia = tokens(css.slice(css.indexOf("@media (prefers-color-scheme: dark)"), css.indexOf(':root[data-theme="dark"]')));

const lum = (hex: string) => {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [1, 3, 5].map((i) => f(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe("result tokens (0145)", () => {
  for (const [name, t] of [["light", light], ["dark", dark], ["dark (media)", darkMedia]] as const) {
    for (const res of ["beat", "mixed", "miss"]) {
      it(`${name}: --${res} reads at 4.5:1 on its chip, on paper and on paper-2`, () => {
        for (const bg of [`${res}-bg`, "paper", "paper-2"]) {
          expect(t[res], `--${res} in ${name}`).toMatch(/^#/);
          expect(ratio(t[res], t[bg]), `--${res} on --${bg} (${name})`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it("the two dark blocks agree", () => {
    for (const k of ["beat", "mixed", "miss", "beat-bg", "mixed-bg", "miss-bg"]) expect(darkMedia[k]).toBe(dark[k]);
  });

  it("the chips stay green, amber and red", () => {
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
      const h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    expect(hue(light.beat)).toBeGreaterThan(100); expect(hue(light.beat)).toBeLessThan(170);
    expect(hue(light.mixed)).toBeGreaterThan(25); expect(hue(light.mixed)).toBeLessThan(50);
    expect(hue(light.miss) < 15 || hue(light.miss) > 345).toBe(true);
  });
});
