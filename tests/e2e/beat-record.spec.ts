import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0151: Marvell's history reads "in line" on Dec 1 ($1.1133 → $1.11) and Aug 27 ($0.9422 → $0.94), so the record above
// it says 1 beat and 2 in line, never "1/4 beats" beside two neutral rows counted as misses. Each row's colour comes
// from the same rule as its words.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const mrvl = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"MRVL"'));
  const [a, b, c, d] = body.history;
  body.history = [
    { ...a, date: "2026-12-01", epsE: 1.1133, epsA: 1.11, surprisePct: -0.2964 },
    { ...b, date: "2026-08-27", epsE: 0.9422, epsA: 0.94, surprisePct: -0.2335 },
    { ...c, date: "2026-05-27", epsE: 0.8076, epsA: 0.8, surprisePct: -0.941 },
    { ...d, date: "2026-03-05", epsE: 0.62, epsA: 0.66, surprisePct: 6.4516 },
  ];
  body.beatRate = { beats: 1, total: 4, inLine: 2 };
  body.read = ["It has beaten the estimate in 1 of its last 4 reports, and come in line with it in 2."];
  delete body.justReported;
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: the record names the in-line reports and the rows agree with it`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/MRVL", mrvl);
    await page.goto("./t/MRVL");
    const card = page.locator("section.card", { hasText: "How it's reacted" });
    await expect(card.locator("h4")).toHaveText(/1\/4 beats · 2 in line/);
    const tones = await card.locator("td[data-tone]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tone")));
    expect(tones).toEqual(["inline", "inline", "miss", "beat"]);
    await expect(card.locator("td[data-tone=inline]").first()).toHaveText("-0.3%"); // 0142 keeps the exact figure, in a neutral colour
    await expect(card.locator("td[data-tone=inline].pos, td[data-tone=inline].neg")).toHaveCount(0);
    // The chart's dots (oldest first) use the same rule.
    expect(await card.locator(".rx-dot").evaluateAll((els) => els.map((e) => e.getAttribute("data-tone")))).toEqual(["beat", "miss", "inline", "inline"]);
    await expect(page.locator(".read")).toContainText("come in line with it in 2");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await card.screenshot({ path: test.info().outputPath(`beat-record-${w}.png`) });
  });
}

// 0169: GameStop's history lists four reports but only Dec 8 has an estimate, so the record has one graded report.
// The header, the Read and the share line name its result, never "0/1 beats" or "0 of its last 1".
const gme = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"GME"'));
  const [a, b, c, d] = body.history;
  body.history = [
    { ...a, date: "2026-12-08", epsE: 0.298, epsA: 0.3, surprisePct: 0.67 },
    { ...b, date: "2026-09-08", epsE: null, epsA: 0.19, surprisePct: null },
    { ...c, date: "2026-06-02", epsE: null, epsA: 0.17, surprisePct: null },
    { ...d, date: "2026-03-24", epsE: null, epsA: 0.29, surprisePct: null },
  ];
  body.beatRate = { beats: 0, total: 1, inLine: 1, of: 4 };
  body.read = ["Only one of its last 4 reports has an estimate we can grade it against, and that one came in line with it."];
  delete body.justReported;
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: a one-report record names its result, never "0 of its last 1"`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/GME", gme);
    await page.goto("./t/GME");
    const card = page.locator("section.card", { hasText: "How it's reacted" });
    await expect(card.locator("h4")).toHaveText(/1 graded report · in line/);
    await expect(page.locator("body")).not.toContainText(/of its last [01]\b|[01]\/1 beats/);
    expect(await card.locator("td[data-tone]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tone")))).toEqual(["inline"]);
    await expect(page.locator(".read")).toContainText("that one came in line with it");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`one-report-record-${w}.png`) });
  });
}
