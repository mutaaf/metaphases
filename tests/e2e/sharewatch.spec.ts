import { test, expect } from "./fixtures";

// 0016: a watchlist shared as /w?s=… opens read-only. Nothing is saved until "Add all" is tapped, then the list
// persists across a reload. The Watchlist page offers "Copy link" for its own list.

const watchOf = (page: import("@playwright/test").Page) => page.evaluate(() => {
  try { const v = JSON.parse(localStorage.getItem("metaphases:v1") || "null"); return v && Array.isArray(v.watch) ? v.watch.map((w: { s: string }) => w.s) : null; } catch { return "unreadable"; }
});

test.describe("a shared list for a new visitor", () => {
  test.use({ lens: "unset" });
  for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }])
  test(`opens read-only, then "Add all" saves it (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("./w?s=AAPL,msft,NVDA,AAPL,NOTAREALTICKER");
    const list = page.getByTestId("shared-list");
    await expect(list.locator(".eyebrow").first()).toHaveText("Shared list · 3 companies");
    await expect(list.locator(".wl-row")).toHaveCount(3);
    await expect(list.locator(".wl-row b").first()).toHaveText("AAPL");
    await expect(page.locator(".lens-scrim")).toHaveCount(0); // a shared link never opens the picker
    await expect(page).toHaveTitle("3 earnings to watch · Metaphases");
    // Read-only: no watchlist in storage yet.
    expect(await watchOf(page)).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const add = page.getByRole("button", { name: "Add all 3 to my watchlist" });
    expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await page.screenshot({ path: `test-results/0016-shared-${size.width}.png` });
    await add.click();
    await expect(page.getByTestId("shared-status")).toHaveText("Added 3 to your watchlist.");
    expect(await watchOf(page)).toEqual(["AAPL", "MSFT", "NVDA"]);
    await page.reload();
    await expect(page.getByTestId("shared-status")).toHaveText("All of these are on your watchlist already.");
    await expect(page.getByRole("button", { name: /Add all/ })).toHaveCount(0);
  });
});

test("adding a shared list keeps her own watchlist, buy prices included", async ({ page }) => {
  await page.addInitScript(() => {
    const k = "metaphases:v1";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    if (!cur.marked) localStorage.setItem(k, JSON.stringify({ ...cur, marked: 1, watch: [{ s: "AAPL", added: "2026-10-01", buy: 150 }] }));
  });
  await page.goto("./w?s=AAPL,DIS");
  await page.getByRole("button", { name: "Add the 1 I don't have" }).click();
  await expect(page.getByTestId("shared-status")).toHaveText("Added 1 to your watchlist.");
  const w = await page.evaluate(() => JSON.parse(localStorage.getItem("metaphases:v1")!).watch);
  expect(w.map((x: { s: string }) => x.s)).toEqual(["AAPL", "DIS"]);
  expect(w[0].buy).toBe(150);
});

test("an empty or junk shared list says so in plain words", async ({ page }) => {
  for (const q of ["./w?s=", "./w?s=%3Cb%3E,ZZZZZZZZ"]) {
    await page.goto(q);
    await expect(page.getByTestId("shared-list").locator("h1")).toHaveText("This shared list is empty.");
    await expect(page.getByRole("button", { name: "Open your watchlist" })).toBeVisible();
  }
});

test("the Watchlist page copies a link that opens the same list", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./watchlist");
  const box = page.getByTestId("wl-share");
  await expect(box).toContainText("never your buy prices or notes");
  await box.getByRole("button", { name: "Copy link" }).click();
  await expect(box.getByRole("button", { name: "Link copied" })).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/\/metaphases\/w\?s=AAPL,NVDA,DIS$/);
  await page.goto(url);
  await expect(page.getByTestId("shared-list").locator(".wl-row")).toHaveCount(3);
});

test("without a clipboard the link shows in a field to select", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); });
  await page.goto("./watchlist");
  const box = page.getByTestId("wl-share");
  await box.getByRole("button", { name: "Copy link" }).click();
  await expect(box.getByLabel("Link to this list")).toHaveValue(/\/metaphases\/w\?s=AAPL,NVDA,DIS$/);
});

test.describe("a long list", () => {
test.use({ seedWatch: [] });
test("a long shared list opens 12 rows, the rest on a tap", async ({ page }) => {
  const syms = ["AAPL", "MSFT", "NVDA", "AMZN", "META", "GOOGL", "TSLA", "NFLX", "DIS", "JPM", "WMT", "KO", "PEP", "COST"];
  await page.goto(`./w?s=${syms.join(",")}`);
  const list = page.getByTestId("shared-list");
  await expect(list.locator(".wl-row")).toHaveCount(12);
  await list.getByRole("button", { name: "Show all 14" }).click();
  await expect(list.locator(".wl-row")).toHaveCount(14);
  await expect(page.getByRole("button", { name: "Add all 14 to my watchlist" })).toBeVisible();
});
});
