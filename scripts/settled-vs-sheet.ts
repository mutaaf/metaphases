// 0229 sweep: every calendar row of the past D days (default 30) with an actual, against the sheet's history actual for
// the same report (`/api/ticker/{s}`), more than a cent apart; rows tagged with another currency (`ac`) are skipped.
// Read both ways (LESSONS 2026-12-26): check each gap against the company's exhibit before deciding which side to fix.
// Read-only against production (or --base). Run: npx -y tsx scripts/settled-vs-sheet.ts [-- --days 30]
import { calendarSheetGaps } from "../shared/settledDays";
import type { EarningsEvent } from "../shared/types";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const BASE = arg("base") ?? "https://mutaafaziz.com/metaphases";
const DAYS = Number(arg("days") ?? 30);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const get = async (p: string) => { for (let i = 0; i < 3; i++) { const r = await fetch(BASE + p); if (r.ok) return r.json() as Promise<any>; await sleep(1500); } throw new Error(`${p} failed`); };

const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const from = iso(new Date(Date.parse(today + "T12:00:00Z") - DAYS * 86400000));
const rows: EarningsEvent[] = [];
for (let d = from; d < today; d = iso(new Date(Date.parse(d + "T12:00:00Z") + 7 * 86400000))) {
  const to = [iso(new Date(Date.parse(d + "T12:00:00Z") + 6 * 86400000)), iso(new Date(Date.parse(today + "T12:00:00Z") - 86400000))].sort()[0];
  const c = await get(`/api/calendar?from=${d}&to=${to}`);
  rows.push(...(c.events as EarningsEvent[]).filter((e) => typeof e.eA === "number"));
}
const sheet: { s: string; date: string; epsA: number | null }[] = [];
for (const s of [...new Set(rows.map((r) => r.s))]) {
  // Spaced reads: back-to-back sheet reads returned empty histories for names that have them (LESSONS 2026-12-26).
  try { const t = await get(`/api/ticker/${encodeURIComponent(s)}`); for (const h of t.history ?? []) sheet.push({ s, date: h.date, epsA: h.epsA ?? null }); } catch { console.log(`${s}: sheet failed`); }
  await sleep(1500);
}
const gaps = calendarSheetGaps(rows, sheet);
console.log(`${from}..${today}: ${rows.length} rows with an actual; ${gaps.length} gap(s)`);
for (const g of gaps) console.log(`  ${g}`);
process.exit(gaps.length ? 1 : 0);
