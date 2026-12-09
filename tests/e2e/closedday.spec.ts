import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0064: rows the feed projects onto Thanksgiving (`c`) are never shown as a dated report. The drawer, the day
// view, the week column and the month cell say "Market closed", don't count them as reporting and file them
// under "Date not confirmed". Clock frozen at 2026-10-31; the November fixture gets two Thanksgiving rows.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");
const HOL = "2026-11-26";
const holRows = [
  { s: "VEEV", d: HOL, h: "amc", q: 3, y: 2027, eE: 2.1, eA: null, rE: 820000000, rA: null, t: 1, c: "Thanksgiving" },
  { s: "MRVL", d: HOL, h: "", q: 3, y: 2027, eE: 1.11, eA: null, rE: 3219504478, rA: null, t: 1, c: "Thanksgiving" },
];

const noSideScroll = async (page: import("@playwright/test").Page) =>
  expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth))).toBeLessThanOrEqual(0);

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => {
    const to = new URL(r.request().url()).searchParams.get("to") ?? "";
    if (to < "2026-11-07") return r.fulfill({ contentType: "application/json", body: fx("calendar-2026-10.json") });
    const body = JSON.parse(fx("calendar-2026-11.json"));
    body.events.push(...holRows);
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`drawer on Thanksgiving at ${size.width}: market closed, rows under "Date not confirmed", no "After close"`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`./?d=${HOL}&day=${HOL}`);
    const drawer = page.locator(".drawer[role=dialog]");
    await expect(drawer.locator(".drawer-head .eyebrow")).toHaveText("Market closed");
    await expect(drawer.locator(".drawer-head .eyebrow")).not.toContainText("reporting");
    await expect(drawer.locator(".sess-head", { hasText: "After close" })).toHaveCount(0);
    const group = drawer.getByTestId("unconfirmed-group");
    await expect(group.locator(".sess-head")).toContainText("Date not confirmed");
    await expect(group.locator(".sess-head .phase-projected")).toHaveCount(1);
    await expect(group).toContainText("Our data feed projects these reports on Thanksgiving, when markets are closed, so they're likely not the real date");
    // 0051's holiday copy holds, softened so it doesn't contradict the rows under it.
    await expect(drawer.locator(".drawer-empty")).toHaveText("Market closed · Thanksgiving. The exchanges are shut, so the dates below aren't confirmed.");
    await expect(group.locator(".erow", { hasText: "VEEV" })).toHaveCount(1);
    await expect(group.locator(".erow", { hasText: "MRVL" })).toHaveCount(1);
    // The generic "projected" note isn't repeated on top of the group's own line.
    await expect(drawer.locator(".notice", { hasText: "projected" })).toHaveCount(0);
    await noSideScroll(page);
    await page.screenshot({ path: test.info().outputPath(`closedday-drawer-${size.width}.png`) });
  });
}

test("the Thanksgiving month cell shows no count; the week column lists the rows only as unconfirmed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`./?d=${HOL}`);
  const cell = page.locator(".cell.holiday", { hasText: "Thanksgiving" });
  await expect(cell).toContainText("Market closed · Thanksgiving");
  await expect(cell.locator(".cell-count")).toHaveCount(0);
  // 0067: the cell says there are unconfirmed rows inside, to the eye and to a screen reader.
  await expect(cell.getByTestId("cell-unconfirmed")).toHaveText(/2 unconfirmed/);
  await expect(cell.locator(".cell-day")).toHaveAccessibleName(/market closed for Thanksgiving\. 2 report dates not confirmed inside/);
  await page.getByRole("button", { name: "week view" }).click();
  const col = page.locator(".wcol", { hasText: "Thanksgiving" });
  await expect(col).toContainText("Market closed · Thanksgiving");
  await expect(col.locator(".cell-count")).toHaveCount(0);
  await expect(col.locator(".sess-mini", { hasText: "After close" })).toHaveCount(0);
  await expect(col.locator(".sess-mini", { hasText: "Date not confirmed" })).toHaveCount(1);
  await expect(col.locator(".wrow-projected", { hasText: "VEEV" })).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath("closedday-week-1440.png") });
});

test("the day view on Thanksgiving files the rows under Date not confirmed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?d=${HOL}`);
  await page.getByRole("button", { name: "day view" }).click();
  const dv = page.locator(".dayview");
  await expect(dv).toContainText("Markets are closed for Thanksgiving");
  await expect(dv.locator(".sess-head", { hasText: "After close" })).toHaveCount(0);
  await expect(dv.getByTestId("unconfirmed-group")).toContainText("VEEV");
  await noSideScroll(page);
});

test("Compass marks a holding's Thanksgiving row as date not confirmed, with no day stated", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const k = "metaphases:v1";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    if (!cur.holdings?.length) localStorage.setItem(k, JSON.stringify({ ...cur, holdings: [{ s: "MRVL", v: 5000 }, { s: "AAPL", v: 4000 }] }));
  });
  await page.goto("./compass");
  const row = page.locator(".ex-row", { hasText: "MRVL" });
  await expect(row.getByTestId("ex-unconfirmed")).toContainText("Date not confirmed");
  await expect(row.locator(".ex-date")).not.toContainText("Nov 26");
  // No date, so it sorts after the dated rows and stays out of the week bars.
  await expect(page.locator(".ex-row").last()).toContainText("MRVL");
  await expect(page.locator(".wk-names", { hasText: "MRVL" })).toHaveCount(0);
  await noSideScroll(page);
  await row.scrollIntoViewIfNeeded();
  await row.screenshot({ path: test.info().outputPath("closedday-compass-390.png") });
});

test("a normal trading day next to the holiday keeps its count, session groups and \"N reporting\"", async ({ page }) => {
  await page.goto("./?d=2026-11-02&day=2026-11-02");
  const drawer = page.locator(".drawer[role=dialog]");
  await expect(drawer.locator(".drawer-head .eyebrow")).toHaveText(/^\d+ popular · \d+ in all$/); // 0109: the drawer gives both counts when the filter hides rows
  await expect(drawer.locator(":scope > .sess .sess-head", { hasText: "After close" })).toHaveCount(1);
  await expect(drawer.getByTestId("unconfirmed-group")).toHaveCount(0);
});

test("the week brief names no day for a Thanksgiving row", async ({ page }) => {
  // 0073: the brief ranks by current caps, and MRVL (−33% since Oct 30) no longer makes the week's top five, so
  // a larger company's projection stands in: CRWD (about $214B) projected onto the holiday.
  await page.route("**/api/calendar**", (r) => {
    const to = new URL(r.request().url()).searchParams.get("to") ?? "";
    if (to < "2026-11-07") return r.fulfill({ contentType: "application/json", body: fx("calendar-2026-10.json") });
    const body = JSON.parse(fx("calendar-2026-11.json"));
    body.events.push(...holRows, { s: "CRWD", d: HOL, h: "amc", q: 3, y: 2027, eE: 0.94, eA: null, rE: 1240000000, rA: null, t: 1, c: "Thanksgiving" });
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?d=${HOL}`);
  await page.getByRole("button", { name: "week view" }).click();
  const brief = page.locator(".brief-head");
  if ((await brief.getAttribute("aria-expanded")) !== "true") await brief.click();
  const row = page.locator(".brief-co", { hasText: "CRWD" });
  await expect(row.getByTestId("brief-unconfirmed")).toContainText("Date not confirmed");
  await expect(row).not.toContainText(/Thu|Nov 26/);
  await noSideScroll(page);
});

// 0072: a past projection no report came out on (`od`, set by the worker) isn't a dated report. Oct 14 has six
// real reports plus NIO's passed projection; Oct 12 has only XPEV's. Both on the October fixture.
test.describe("0072 past projections that never happened", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/calendar**", (r) => {
      const to = new URL(r.request().url()).searchParams.get("to") ?? "";
      if (to >= "2026-11-07") return r.fulfill({ contentType: "application/json", body: fx("calendar-2026-11.json") });
      const body = JSON.parse(fx("calendar-2026-10.json"));
      body.events.push(
        { s: "NIO", d: "2026-10-14", h: "", q: 3, y: 2026, eE: -2.1, eA: null, rE: 2.2e10, rA: null, t: 1, od: true },
        { s: "XPEV", d: "2026-10-12", h: "", q: 3, y: 2026, eE: -0.4, eA: null, rE: 1.9e10, rA: null, t: 1, od: true },
        // 0080: the feed had figures for PATH that its own report history doesn't have; the worker withheld them.
        { s: "PATH", d: "2026-10-14", h: "dmh", q: 3, y: 2027, eE: 0.1954, eA: null, rE: 451950780, rA: null, t: 1, od: true, pf: 1 },
      );
      r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
  });

  for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`Oct 14 drawer at ${size.width}: "6 reporting", NIO under "Date not confirmed" with the overdue line, no "No figures yet"`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("./?d=2026-10-14&day=2026-10-14");
      const drawer = page.locator(".drawer[role=dialog]");
      await expect(drawer.locator(".drawer-head .eyebrow")).toHaveText("6 reporting");
      const group = drawer.getByTestId("unconfirmed-group");
      await expect(group.locator(".sess-head")).toContainText("Date not confirmed");
      await expect(group.getByTestId("overdue-note")).toHaveText("Our data feed expected this report on this day, but no results came out then, so it isn't counted as reporting. Check the company's own announcements for the real date.");
      await expect(group).not.toContainText("markets are closed");
      const nio = group.locator(".erow", { hasText: "NIO" });
      await expect(nio.getByTestId("erow-overdue")).toHaveText("No report that day");
      await expect(nio).not.toContainText("No figures yet");
      await expect(drawer.locator(".sess .erow", { hasText: "NIO" })).toHaveCount(1); // only in the group, not under a session
      // 0080: PATH's withheld figures: its own line, no beat or miss, not counted, not under "During hours".
      await expect(group.getByTestId("phantom-note")).toHaveText("Our data feed listed results for this company on this day, but its own report history has no report then, so we don't show those figures or count it as reporting. Check the company's own announcements for the real date.");
      const path = group.locator(".erow", { hasText: "PATH" });
      await expect(path.getByTestId("erow-overdue")).toHaveText("No report that day");
      await expect(path.locator(".chip.res-beat, .chip.res-miss")).toHaveCount(0);
      await expect(path).not.toContainText("Actual");
      await expect(drawer.locator(".sess .erow", { hasText: "PATH" })).toHaveCount(1);
      await noSideScroll(page);
      await group.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`overdue-drawer-${size.width}.png`) });
    });
  }

  test("a day with only a passed projection says none confirmed and its month cell has no count", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("./?d=2026-10-12");
    const cell = page.locator(".cell", { hasText: "XPEV" });
    await expect(cell).toHaveCount(1);
    await expect(cell.locator(".cell-count")).toHaveCount(0);
    const c14 = page.locator(".cell", { hasText: "BAC" }); // Oct 14: NIO may sit past the tiles shown
    await expect(c14.locator(".cell-count")).toHaveText("06");
    await page.goto("./?d=2026-10-12&day=2026-10-12");
    const drawer = page.locator(".drawer[role=dialog]");
    await expect(drawer.locator(".drawer-head .eyebrow")).toHaveText("None confirmed");
    await expect(drawer.locator(".drawer-empty")).toContainText("expected but didn't come out that day");
    await expect(drawer.getByTestId("unconfirmed-group")).toContainText("XPEV");
    // The day view's dek doesn't count it either.
    await page.goto("./?d=2026-10-12");
    await page.getByRole("button", { name: "day view" }).click();
    await expect(page.locator(".dek")).not.toContainText("1 companies report");
  });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`0067 at ${size.width}: the brief says 2 dates not confirmed and the holiday cell says 2 unconfirmed`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`./?d=${HOL}`);
    await expect(page.locator("section.brief").getByTestId("brief-unconfirmed-count")).toHaveText(/2 dates not confirmed/);
    const cell = page.locator(".cell.holiday", { hasText: "Thanksgiving" });
    await expect(cell.getByTestId("cell-unconfirmed")).toHaveText(/2 unconfirmed/);
    await noSideScroll(page);
    await page.screenshot({ path: test.info().outputPath(`closedday-brief-${size.width}.png`) });
  });
}

// 0078: a feed date Nasdaq lists on another day (no company date) isn't a report once its day comes. Fri Oct 30
// (the frozen clock is Sat Oct 31): CVX's feed row, Nasdaq says Tue Nov 3; XOM reported that day.
test.describe("0078 a contested date that reached its day", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/calendar**", (r) => {
      const to = new URL(r.request().url()).searchParams.get("to") ?? "";
      if (to >= "2026-11-07") return r.fulfill({ contentType: "application/json", body: fx("calendar-2026-11.json") });
      const body = JSON.parse(fx("calendar-2026-10.json"));
      body.events.push(
        { s: "CVX", d: "2026-10-30", h: "bmo", q: 3, y: 2026, eE: 1.7, eA: null, rE: 4.9e10, rA: null, t: 1, x: "differs", xd: "2026-11-03", xh: "bmo" },
        { s: "XOM", d: "2026-10-30", h: "bmo", q: 3, y: 2026, eE: 1.8, eA: 1.9, rE: 8.4e10, rA: 8.5e10, t: 1 },
      );
      r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
  });

  for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`Oct 30 drawer at ${size.width}: "1 reporting", CVX under "Date not confirmed" with both days, never "Figures pending"`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("./?d=2026-10-30&day=2026-10-30");
      const drawer = page.locator(".drawer[role=dialog]");
      await expect(drawer.locator(".drawer-head .eyebrow")).toHaveText("1 reporting");
      const group = drawer.getByTestId("unconfirmed-group");
      await expect(group.locator(".sess-head")).toContainText("Date not confirmed");
      await expect(group.getByTestId("contested-note")).toHaveText("Our data feed put this report on this day, but Nasdaq's calendar lists another day (shown on the row) and we haven't found a company announcement, so it isn't counted as reporting.");
      await expect(group.getByTestId("overdue-note")).toHaveCount(0);
      const cvx = group.locator(".erow", { hasText: "CVX" });
      await expect(cvx.locator(".erow-x")).toHaveText("Nasdaq: Tue, Nov 3, before open");
      await expect(cvx.getByTestId("figures-pending")).toHaveCount(0);
      await expect(drawer.locator(".sess .erow", { hasText: "CVX" })).toHaveCount(1); // only in the group
      await expect(drawer.locator(".sess .erow", { hasText: "XOM" })).toHaveCount(1);
      await noSideScroll(page);
      await group.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`contested-drawer-${size.width}.png`) });
    });
  }
});
