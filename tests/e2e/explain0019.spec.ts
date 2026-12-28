// 0019 · "Explain like I'm new": in the Everyday lens a "?" beside the sheet's numbers (and Hype Check's grade and
// swing) opens that number's plain-English explanation with no network; the AI writes only on "Explain more".
import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

const nvda = JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8"));

const sse = (t: string) => `data: ${JSON.stringify({ t })}\n\ndata: ${JSON.stringify({ done: true, provider: "edge", model: "m" })}\n\n`;

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test.describe(`explain a number at ${w}px (0019)`, () => {
    test.use({ lens: "everyday", viewport: { width: w, height: h } });

    test("the typical move opens its explanation, AI only on a tap, Escape closes it and keeps the sheet", async ({ page }) => {
      const ai: unknown[] = [];
      await page.route("**/api/ai/stream", (r) => { ai.push(r.request().postDataJSON()); return r.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: sse("NVIDIA's stock has **swung about 4.8%** after recent reports.") }); });
      await page.goto("./?t=NVDA");
      const sheet = page.getByRole("dialog", { name: /NVIDIA Corporation earnings/ });
      const q = sheet.getByRole("button", { name: "What does the typical move mean?" });
      await expect(q).toBeVisible();
      await expect(q).toHaveAttribute("aria-expanded", "false");
      const reqs: string[] = [];
      page.on("request", (r) => reqs.push(r.url()));
      await q.click();
      const panel = sheet.getByRole("region", { name: "Typical move, explained" });
      await expect(panel).toBeVisible();
      await expect(q).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toContainText("After its recent reports, NVIDIA's stock has moved about 4.8% on average, up or down.");
      await expect(panel).toContainText("On $1,000 of the stock, that's a swing of about $48 either way.");
      expect(reqs.filter((u) => u.includes("/api/")), "the words need no network").toEqual([]);
      expect(ai).toHaveLength(0);
      await expect(panel).toBeFocused();
      // No horizontal scroll on a phone, and the panel stays inside the sheet.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const pb = (await panel.boundingBox())!, sb = (await sheet.boundingBox())!;
      expect(pb.x).toBeGreaterThanOrEqual(sb.x);
      expect(pb.x + pb.width).toBeLessThanOrEqual(sb.x + sb.width + 1);
      await page.screenshot({ path: `test-results/explain0019-move-${w}.png` });

      await panel.getByRole("button", { name: "Explain more with AI" }).click();
      await expect(panel.getByTestId("why-ai")).toContainText("swung about 4.8%");
      expect(ai).toHaveLength(1);
      expect(ai[0]).toMatchObject({ task: "ask", provider: "edge" });
      expect((ai[0] as { question: string }).question).toContain("NVDA's typical move (±4.8%)");

      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(sheet).toBeVisible();
      await expect(q).toBeFocused();

      // Reopening reads the day's cached answer: no second AI call.
      await q.click();
      await sheet.getByRole("button", { name: "Explain more with AI" }).click();
      await expect(sheet.getByTestId("why-ai")).toContainText("swung about 4.8%");
      expect(ai).toHaveLength(1);
    });

    test("EPS, revenue and the quality grade each explain themselves; one panel at a time", async ({ page }) => {
      await page.goto("./?t=NVDA");
      const sheet = page.getByRole("dialog", { name: /NVIDIA Corporation earnings/ });
      await sheet.getByRole("button", { name: "What does the eps estimate mean?" }).click();
      await expect(sheet.getByRole("region", { name: "EPS estimate, explained" })).toContainText("Wall Street analysts expect NVIDIA to earn about $2.53 for each share this quarter.");
      await sheet.getByRole("button", { name: "What does the revenue estimate mean?" }).click();
      await expect(sheet.getByRole("region", { name: "EPS estimate, explained" })).toBeHidden();
      await expect(sheet.getByRole("region", { name: "Revenue estimate, explained" })).toContainText("about $111B in sales");
      const g = sheet.getByRole("button", { name: "What does the quality grade mean?" });
      await g.scrollIntoViewIfNeeded();
      await g.click();
      const qp = sheet.getByRole("region", { name: "Quality grade, explained" });
      await expect(qp).toContainText("NVIDIA scores a B+ on our long-term quality rules");
      await expect(qp).toContainText("valuation, profitability, growth and health");
      await expect(qp).not.toContainText(/\b(buy|sell)\b/i);
      await qp.screenshot({ path: `test-results/explain0019-quality-${w}.png` });
    });

    test("Hype Check explains the grade and the swing", async ({ page }) => {
      await page.goto("./check?text=" + encodeURIComponent("$NVDA"));
      const card = page.getByRole("article", { name: "Hype check: NVIDIA Corporation" });
      await card.getByRole("button", { name: "What does the quality grade mean?" }).click();
      await expect(card.getByRole("region", { name: "Quality grade, explained" })).toContainText("The full read shows each check with its numbers.");
      await page.screenshot({ path: `test-results/explain0019-check-${w}.png` });
    });
  });
}

test.describe("a long figure stays whole beside its '?' at 390px (0019)", () => {
  test.use({ lens: "everyday", viewport: { width: 390, height: 844 } });
  test("won-denominated estimates", async ({ page }) => {
    const d = structuredClone(nvda);
    d.next = { ...d.next, currency: "KRW", epsE: 1234.5, revE: 79.25e12 };
    await page.route("**/api/ticker/NVDA", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(d) }));
    await page.goto("./?t=NVDA");
    for (const f of ["eps", "revenue", "move"]) {
      const dd = page.locator(".nc-stats dd", { has: page.locator(`[data-why="${f}"]`) });
      const btn = (await dd.locator(".why-btn").boundingBox())!, box = (await dd.boundingBox())!;
      // The figure itself is never broken mid-number (₩1234.50); the "?" may drop under it, inside the column.
      const lines = await dd.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el.firstChild!); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
      expect(lines, `${f}: figure on one line`).toBe(1);
      expect(btn.x + btn.width).toBeLessThanOrEqual(box.x + box.width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.locator(".next-card").screenshot({ path: "test-results/explain0019-long-390.png" });
  });
});

test.describe("the Trader lens keeps its numbers bare (0019)", () => {
  test.use({ lens: "trader" });
  test("no '?' beside the sheet's numbers", async ({ page }) => {
    await page.goto("./?t=NVDA");
    await expect(page.locator(".nc-stats")).toBeVisible();
    await expect(page.locator(".why-btn")).toHaveCount(0);
  });
});
