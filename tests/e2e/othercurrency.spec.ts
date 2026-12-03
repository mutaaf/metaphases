// 0140: VinFast's feed actual is in Vietnamese dong (−12,064.65 a share) beside a dollar estimate (−$0.38). The drawer
// printed "ACTUAL −$12064.65 · BASIS DIFFERS". Each figure keeps its own currency, and the row is never judged.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));
const VFS = { s: "VFS", d: "2026-10-29", h: "bmo", q: 3, y: 2026, eE: -0.3771, eA: -12064.65, rE: 1225163663, rA: 32855451525000, t: 1, pr: "s", ac: "VND" };

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => {
    const to = new URL(r.request().url()).searchParams.get("to") ?? "";
    const body = fx(to < "2026-11-07" ? "calendar-2026-10.json" : "calendar-2026-11.json");
    if (to < "2026-11-07") body.events.push(VFS);
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

test("the day drawer shows the dong actual in dong, the estimate in dollars, and no result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?d=2026-10-29&day=2026-10-29");
  const row = page.locator("[role=dialog] .erow", { hasText: "VFS" }).first();
  await expect(row.locator("[data-testid=erow-actual]")).toContainText("-₫12064.65");
  await expect(row).toContainText("-$0.38");
  await expect(row).not.toContainText("$12064");
  await expect(row.locator("[data-testid=eps-currency]")).toHaveText(/other currency/i);
  await expect(row.locator("[data-testid=eps-basis]")).toHaveCount(0);
  await expect(row.locator(".chip.res-beat, .chip.res-miss, .chip.res-mixed")).toHaveCount(0);
  // The figure stays on one line (the minus sign once wrapped onto a line of its own).
  const fig = row.locator("[data-testid=erow-actual]");
  const h = await fig.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el.lastChild!); return r.getClientRects().length; });
  expect(h).toBe(1);
  // The row fits a phone: nothing in it runs past the drawer's right edge.
  const box = await row.boundingBox();
  const right = await row.evaluate((el) => Math.max(...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right)));
  expect(right).toBeLessThanOrEqual(box!.x + box!.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/0140-drawer-390.png" });
});

test("desktop: the same row reads the same", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./?d=2026-10-29&day=2026-10-29");
  const row = page.locator("[role=dialog] .erow", { hasText: "VFS" }).first();
  await expect(row.locator("[data-testid=erow-actual]")).toContainText("-₫12064.65");
  await expect(row.locator("[data-testid=eps-currency]")).toBeVisible();
  await page.screenshot({ path: "test-results/0140-drawer-1440.png" });
});
