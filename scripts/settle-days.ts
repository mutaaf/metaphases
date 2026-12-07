// 0148 bounce 1: writes `data/settled-days.json`, the committed copy of finished past days that every colo serves the
// same way (see shared/settledDays.ts). It reads production's own calendar while the feed still has the days, several
// times per week (cache-busted, so different reads can land on different cache machines), and for each day keeps the
// read with the most feed rows (fewest Nasdaq fills, `ns`), never one that warned about the day. Nasdaq-filled rows
// keep no session (Nasdaq gives none for a past day, and the feed's projected hour isn't the company's habit: VZ
// reports before the open, its projection says after the close). Days already in the file are
// left alone unless --force: a settled day doesn't change, and a wrong figure is corrected in data/settled-figures.json.
// (--force re-reads production, which serves a settled day from this file: it only helps for days younger than that.)
//
// Run: npm run settle:days [-- --from 2026-10-26] [-- --through 2026-11-23] [-- --reads 6] [-- --force] [-- --dry]
// The Keeper runs it weekly (agents/prompts/keeper.md), so each day is captured two or three times before the feed's
// ~30-day history drops it.
import { readFileSync, writeFileSync } from "node:fs";
import { dayCacheRow, SETTLED_MIN_AGE_DAYS, validateSettledDays, type SettledDaysFile } from "../shared/settledDays";
import type { EarningsEvent } from "../shared/types";
import { isTradingDay } from "../shared/feedHorizon";

const FILE = new URL("../data/settled-days.json", import.meta.url);
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const flag = (k: string) => process.argv.includes(`--${k}`);
const BASE = arg("base") ?? "https://mutaafaziz.com/metaphases";
const READS = Number(arg("reads") ?? 6);

const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const nyToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const weekday = (d: string) => { const w = new Date(d + "T12:00:00Z").getUTCDay(); return w !== 0 && w !== 6; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const today = nyToday();
const edge = addDays(today, -SETTLED_MIN_AGE_DAYS);
const through = [arg("through") ?? edge, edge].sort()[0];
const from = arg("from") ?? addDays(today, -49);

const file: SettledDaysFile = JSON.parse(readFileSync(FILE, "utf8"));
const want: string[] = [];
for (let d = from; d <= through; d = addDays(d, 1)) if (weekday(d) && (flag("force") || !(d in file.days))) want.push(d);
if (!want.length) { console.log(`settle-days: nothing to settle (${from} → ${through} already in the file)`); process.exit(0); }

async function read(f: string, t: string): Promise<{ colo: string; events: EarningsEvent[]; warnings: string[] } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${BASE}/api/calendar?from=${f}&to=${t}&_r=${Math.random().toString(36).slice(2)}`, { headers: { "User-Agent": "metaphases-settle-days" } });
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { events: EarningsEvent[]; warnings?: string[] };
      return { colo: (r.headers.get("cf-ray") ?? "").split("-")[1] ?? "?", events: body.events ?? [], warnings: body.warnings ?? [] };
    } catch { await sleep(2000 * (attempt + 1)); }
  }
  return null;
}

const sig = (rows: EarningsEvent[]) => rows.map((e) => `${e.s}|${e.h}|${e.eA ?? ""}|${e.eE ?? ""}`).sort().join(",");

// One read per Monday–Friday week (the client's chunk shape).
const byWeek = new Map<string, string[]>();
for (const d of want) { const mon = addDays(d, 1 - new Date(d + "T12:00:00Z").getUTCDay()); (byWeek.get(mon) ?? byWeek.set(mon, []).get(mon)!).push(d); }
const weeks = [...byWeek.values()];

const report: string[] = [];
let wrote = 0;
for (const w of weeks) {
  const reads = [];
  for (let i = 0; i < READS; i++) { const r = await read(w[0], w[w.length - 1]); if (r) reads.push(r); await sleep(300); }
  for (const d of w) {
    const ok = reads.filter((r) => !r.warnings.some((x) => x.includes(d)));
    const byRead = ok.map((r) => ({ colo: r.colo, rows: r.events.filter((e) => e.d === d) }));
    const shapes = new Set(byRead.map((r) => sig(r.rows)));
    const colos = [...new Set(reads.map((r) => r.colo))].join("/");
    if (!byRead.length) { report.push(`${d}: skipped, every read (${reads.length}) warned about it`); continue; }
    if (!isTradingDay(d)) { file.days[d] = []; wrote++; report.push(`${d}: market closed, settled empty`); continue; }
    // Most feed rows first (a Finnhub copy beats a Nasdaq fill: sessions, revenue, every tracked name), then most rows,
    // then most actuals and sessions.
    const score = (rows: EarningsEvent[]) => [rows.filter((e) => !e.ns).length, rows.length, rows.filter((e) => e.eA != null).length, rows.filter((e) => e.h).length];
    const cmp = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };
    byRead.sort((a, b) => cmp(score(a.rows), score(b.rows)));
    const best = byRead[0];
    if (!best.rows.length) { report.push(`${d}: skipped, no rows in any read`); continue; }
    // Reads that tie on every count but differ in figures or sessions are the colo split this file exists to end:
    // don't pick one by order. Re-run later, or settle by hand with --force.
    const ties = new Set(byRead.filter((r) => cmp(score(r.rows), score(best.rows)) === 0).map((r) => sig(r.rows)));
    if (ties.size > 1 && !flag("force")) { report.push(`${d}: skipped, ${ties.size} equally full reads disagree (${colos})`); continue; }
    const seen = new Set<string>();
    const rows = best.rows
      .map((e) => dayCacheRow(e as EarningsEvent & Record<string, unknown>))
      .filter((e): e is EarningsEvent => !!e && e.d === d && !seen.has(e.s) && !!seen.add(e.s))
      .sort((a, b) => (a.s < b.s ? -1 : 1));
    file.days[d] = rows;
    wrote++;
    report.push(`${d}: ${rows.length} rows (${rows.filter((e) => e.ns).length} Nasdaq-filled) from ${best.colo}; ${ok.length}/${reads.length} reads clean, ${shapes.size} distinct answer(s) across ${colos}`);
  }
}

// Review: the file is bundled into the worker, so it keeps a season and a half (the strip reads 42 days, Retrace less);
// older days fall back to the caches as before.
const KEEP_DAYS = 120;
for (const d of Object.keys(file.days)) if (d < addDays(today, -KEEP_DAYS)) delete file.days[d];
const errs = validateSettledDays(file);
if (errs.length) { console.error(errs.slice(0, 20).join("\n")); process.exit(1); }
const days = Object.keys(file.days).sort();
// One row per line, so a review sees each settled report.
const body = `{\n  "_readme": ${JSON.stringify(file._readme ?? "")},\n  "days": {\n${days.map((d) => `    ${JSON.stringify(d)}: [\n${file.days[d].map((e) => `      ${JSON.stringify(e)}`).join(",\n")}\n    ]`).join(",\n")}\n  }\n}\n`;
console.log(report.join("\n"));
if (flag("dry")) console.log(`settle-days: dry run, ${wrote} day(s) not written`);
else { writeFileSync(FILE, body); console.log(`settle-days: wrote ${wrote} day(s); the file holds ${days.length} (${days[0]} → ${days[days.length - 1]})`); }
