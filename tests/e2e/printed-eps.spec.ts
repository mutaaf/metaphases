// 0162: Costco's release prints $5.66 a share; the calendar grades the Street's ex-items $4.93 (it leaves out one-time
// tax benefits and tariff refunds) against the $5.02 bar. The day drawer names the printed figure under the graded one,
// so a reader who saw $5.66 in the news finds it here, and the figure column still fits a phone.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));
const COST = { s: "COST", d: "2026-10-29", h: "amc", q: 1, y: 2027, eE: 5.0201, eA: 4.93, rE: 75976096176, rA: 75767000000, t: 1, pA: 5.66 };

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => {
    const to = new URL(r.request().url()).searchParams.get("to") ?? "";
    const body = fx(to < "2026-11-07" ? "calendar-2026-10.json" : "calendar-2026-11.json");
    if (to < "2026-11-07") body.events = [...body.events.filter((e: { s: string }) => e.s !== "COST"), COST];
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`the drawer names the release's $5.66 under the graded $4.93 at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("./?d=2026-10-29&day=2026-10-29");
    const row = page.locator("[role=dialog] .erow", { hasText: "COST" }).first();
    const fig = row.locator("[data-testid=erow-actual]");
    await expect(fig).toContainText("$4.93");
    await expect(fig.locator("[data-testid=erow-printed]")).toHaveText("release $5.66");
    await expect(fig.locator("[data-testid=erow-printed]")).toHaveAttribute("title", /release says \$5\.66 a share/);
    // Still judged on $4.93 against $5.02: a miss.
    await expect(row.locator(".chip.res-miss")).toBeVisible();
    // The figure column doesn't wrap: each line of it is one line, and nothing runs past the row.
    for (const sel of ["[data-testid=erow-printed]"]) {
      const lines = await fig.locator(sel).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
      expect(lines).toBe(1);
    }
    const box = await row.boundingBox();
    const right = await row.evaluate((el) => Math.max(...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right)));
    expect(right).toBeLessThanOrEqual(box!.x + box!.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    await row.screenshot({ path: `test-results/0162-drawer-${w}.png` });
    await page.screenshot({ path: `test-results/0162-drawer-page-${w}.png` });
  });
}
