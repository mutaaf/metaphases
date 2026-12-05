import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0095: on a phone the next-report time line used to wrap as a centred button block, leaving "· in 4 days" on a line of
// its own that started with the separator, and the date broke "Tuesday, November / 24". The line reads left-aligned,
// no rendered line starts with "·", and the date stays on one line. Desktop keeps the one-line card.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const sheetFor = (sym: string, next: Record<string, unknown>) => async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', `"${sym}"`));
  delete body.next.projected; delete body.next.nasdaq; delete body.next.hs;
  body.next = { ...body.next, date: "2026-11-04", session: "", quarter: 3, year: 2027, confirmed: "https://example.com/notice", ...next };
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

/** Each rendered line of an element's text, as the characters on it (Range rects, so a wrapped button counts too). */
const lines = (page: import("@playwright/test").Page, testid: string) =>
  page.locator(`.next-card ${testid}`).evaluate((root) => {
    const rows = new Map<number, string>();
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent ?? "";
      for (let i = 0; i < t.length; i++) {
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
        const box = r.getClientRects()[0];
        if (!box || box.width === 0) continue;
        const top = Math.round(box.top / 4) * 4;
        rows.set(top, (rows.get(top) ?? "") + t[i]);
      }
    }
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s.trim()).filter(Boolean);
  });

const cases: [string, Record<string, unknown>, RegExp][] = [
  ["DELL", { date: "2026-11-24", usual: "amc" }, /Time not announced · usually after the close/],
  ["MRVL", { date: "2026-11-04", session: "amc", confirmed: "", nasdaq: { date: "2026-11-04", session: "bmo" } }, /Time unconfirmed/],
  ["ADSK", { date: "2026-11-25", session: "amc" }, /After close/],
];

for (const [sym, next, words] of cases) {
  test(`${sym}: the next-report time line reads left-aligned, never starts a line with "·", and the date stays on one line`, async ({ page }, info) => {
    await page.route(`**/api/ticker/${sym}`, sheetFor(sym, next));
    await page.goto(`./t/${sym}`);
    const sess = page.locator(".next-card [data-testid=nc-session]");
    await expect(sess).toContainText(words);
    await expect(sess).toContainText(/in \d+ days/i);
    expect(await sess.locator(".term-btn").evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/^(start|left)$/);
    const got = await lines(page, "[data-testid=nc-session]");
    for (const l of got) expect(l, `a line of ${JSON.stringify(got)}`).not.toMatch(/^·/);
    const date = await lines(page, "h3");
    expect(date, "the date on one line").toHaveLength(1);
    if (info.project.name === "desktop") expect(got, "desktop keeps one line").toHaveLength(1);
    else {
      expect(got.at(-1), "the countdown has its own line on a phone").toMatch(/^in \d+ days$/);
      expect(await sess.locator(".nc-in").evaluate((el) => (el as HTMLElement).innerText.trim())).toMatch(/^In \d+ days$/);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.locator(".next-card").screenshot({ path: info.outputPath(`next-line-${sym}.png`) });
  });
}

// Narrower phones (360 px) and the projected "Around …" heading: the month and day never split, the countdown never
// leads with "·". The heading may break after the comma, never before the day.
test("at 360 px a long date and a projected one keep month and day together", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "phone widths only");
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route("**/api/ticker/DELL", sheetFor("DELL", { date: "2026-11-25", usual: "amc" }));
  await page.route("**/api/ticker/CRM", sheetFor("CRM", { date: "2026-12-30", session: "amc", projected: true, confirmed: "" }));
  for (const [sym, head] of [["DELL", /Wednesday, November.25/], ["CRM", /Around Wednesday, December.30/]] as const) {
    await page.goto(`./t/${sym}`);
    await expect(page.locator(".next-card h3")).toHaveText(head);
    const date = await lines(page, "h3");
    expect(date.at(-1), JSON.stringify(date)).toMatch(/(November|December)\s\d+$/);
    for (const l of await lines(page, "[data-testid=nc-session]")) expect(l).not.toMatch(/^·/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.locator(".next-card").screenshot({ path: info.outputPath(`next-line-360-${sym}.png`) });
  }
});
