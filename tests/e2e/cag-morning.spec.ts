import { test, expect } from "./fixtures";

// 0203: Conagra's Jan 6 report is before the open (its notice: the release is "issued that morning prior to" a
// 9:30 a.m. ET Q&A). The day view files it under "Before open" with the company's link, never "Time TBD".
// Clock frozen at 2026-10-31; the calendar read for January returns the row as the worker now serves it (the worker's
// side is proven in tests/unit/cagMorning0203.test.ts; this spec pins the layout and takes the 390/1440 screenshots).
const DAY = "2027-01-06";
const SRC = "https://finviz.com/news/430158/conagra-brands-to-release-fiscal-2027-second-quarter-earnings-on-january-6-2027";
const rows = [
  { s: "CAG", d: DAY, h: "bmo", q: 2, y: 2027, eE: 0.4, eA: null, rE: 2.9e9, rA: null, t: 0, o: SRC },
  { s: "WS", d: DAY, h: "amc", q: 2, y: 2027, eE: 0.6, eA: null, rE: 8.5e8, rA: null, t: 0, o: "https://finviz.com/news/430841/worthington-steel-to-webcast-discussion-of-second-quarter-2027-results-on-january-7" },
];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => {
    const u = new URL(r.request().url());
    const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
    const events = rows.filter((e) => e.d >= from && e.d <= to);
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ from, to, events, warnings: [] }) });
  });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Jan 6 day view at ${size.width}: CAG under Before open, not Time TBD`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`./?d=${DAY}&day=${DAY}`);
    const drawer = page.locator(".drawer[role=dialog]");
    // Both are outside the popular list, so they sit under "more reporting": open it.
    await drawer.locator("summary", { hasText: /more reporting/i }).click();
    const cag = drawer.locator(".erow", { hasText: "CAG" });
    await expect(cag).toHaveCount(1);
    await expect(cag).toBeVisible();
    const before = drawer.locator(".sess-head", { hasText: "Before open" });
    await expect(before).toBeVisible();
    // The company's word: no "usual time" or "not confirmed" caveat on the row.
    await expect(cag).not.toContainText(/usual time|not confirmed/i);
    // CAG's row sits after the "Before open" heading and before the "After close" one.
    const order = await drawer.evaluate((d) => [...d.querySelectorAll(".sess-head, .erow")].map((n) => n.classList.contains("sess-head") ? `#${n.textContent}` : (n.textContent ?? "").includes("CAG") ? "CAG" : "row"));
    const i = order.findIndex((x) => x === "CAG");
    const head = order.slice(0, i).reverse().find((x) => x.startsWith("#"));
    expect(head).toContain("Before open");
    await cag.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`cag-jan6-${size.width}.png`) });
  });
}
