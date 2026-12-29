// 0241: a report released on a weekend (BRK.B's Saturdays, BKR's Sundays) has its move measured Friday → Monday, so its
// row carries a move and the sheet's "no feed says whether that report came before the open or after the close"
// footnote is only for weekday rows whose move is really unknown.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const nio = () => JSON.parse(readFileSync(new URL("../fixtures/ticker-NIO.json", import.meta.url), "utf8"));
const SHOTS = process.env.SHOTS_DIR;

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`closed-day rows at ${size.width}: a move, no partial banner, no session footnote`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.route("**/api/ticker/NIO", async (r) => {
      const body = nio();
      // Two Sunday releases with no session, measured over the weekend (as the worker now serves them).
      body.history[1] = { ...body.history[1], date: "2026-07-26", session: "", move: 4.1 };
      body.history[3] = { ...body.history[3], date: "2026-01-25", session: "", move: -6.2 };
      body.warnings = [];
      await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto("./?t=NIO");
    const sheet = page.locator(".sheet");
    await expect(sheet.locator(".rx-table tbody tr").nth(1)).toContainText("+4.1%");
    await expect(sheet.locator(".rx-table tbody tr").nth(3)).toContainText("-6.2%");
    await expect(sheet.locator("[data-testid=rx-untimed]")).toHaveCount(0);
    await expect(sheet.getByText(/Partial picture/)).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/0241-${size.width}.png` });
  });
}

test("a weekday row with no session and no move still gets the footnote", async ({ page }) => {
  await page.route("**/api/ticker/NIO", async (r) => {
    const body = nio();
    body.history[1] = { ...body.history[1], date: "2026-07-26", session: "", move: 4.1 };
    body.history[2] = { ...body.history[2], session: "", move: null };
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("./?t=NIO");
  await expect(page.locator(".sheet [data-testid=rx-untimed]")).toContainText("before the open or after the close");
});
