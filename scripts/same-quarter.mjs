#!/usr/bin/env node
// 0185: write data/same-quarter.json, the day each company reported the same quarter last year, for every company the
// calendar projects (no company date) from today to DAYS ahead. The calendar can't read each company's Nasdaq history
// per request, so it reads this file to keep a projection weeks before that anniversary off the day (shared/sameQuarter.ts).
// The sheet reads Nasdaq live with the same rule. Re-run each Keeper run, and whenever the critic finds a projected
// date the file doesn't cover (`npm run sameq`). Reads production's /api/calendar, then Nasdaq's earnings-surprise table.
//
//   node scripts/same-quarter.mjs [--days 80] [--from YYYY-MM-DD] [SYM ...]
//
// Entries for companies not read this time are kept: an old entry can't misfire, because its newest report (`n`) must be
// 30 to 160 days before the projected day (once the company reports again, it no longer matches).
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const days = +opt("--days", "80");
// New York's date, as the worker's `today` (todayNY): a UTC stamp is "tomorrow" there after 7 p.m. ET, and the worker ignores
// a file whose `asOf` is after its today, so a UTC-evening run left the rule off until New York's midnight (0185, live).
const nyToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const today = opt("--from", nyToday());
const extra = args.filter((a) => /^[A-Z.\-]{1,10}$/.test(a));
const SITE = process.env.SITE ?? "https://mutaafaziz.com/metaphases";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const FILE = new URL("../data/same-quarter.json", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const getJson = async (url) => {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { "User-Agent": BROWSER, Accept: "application/json" } }).catch(() => null);
    if (r?.ok) return r.json();
    if (r && r.status !== 429 && r.status < 500) throw new Error(`${r.status} ${url}`);
    await sleep(2000 * (i + 1));
  }
  throw new Error(`gave up on ${url}`);
};
const MON = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
const period = (s) => { const m = /^([A-Z][a-z]{2})\w* (\d{4})$/.exec(String(s ?? "").trim()); return m && MON[m[1]] ? `${m[2]}-${MON[m[1]]}` : null; };
const nqDate = (s) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s ?? "").trim()); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
const shiftMonths = (ym, n) => { const t = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };

// Same rule as shared/sameQuarter.ts sameQuarterOf (kept in step by tests/unit/sameQuarter0185.test.ts on the file).
const sameQuarterOf = (rows) => {
  const top = rows[0];
  if (!top?.date || !top.period) return null;
  const q = shiftMonths(top.period, -9);
  const hit = rows.find((r) => r.period === q && r.date);
  return hit && hit.date < top.date ? { n: top.date, q, d: hit.date } : null;
};

// A week at a time, as the app reads it: a wide range spends the worker's subrequests and comes back partial (warnings).
const syms = new Set(extra);
const end = addDays(today, days);
let partial = 0;
for (let from = today; from <= end; from = addDays(from, 7)) {
  const to = addDays(from, 6) > end ? end : addDays(from, 6);
  for (let i = 0; i < 4; i++) {
    const cal = await getJson(`${SITE}/api/calendar?from=${from}&to=${to}`);
    for (const e of cal.events ?? []) if (!e.o && e.d > today && e.eA == null) syms.add(e.s);
    if (!(cal.warnings ?? []).length) break;
    if (i === 3) partial++;
    await sleep(5000 * (i + 1));
  }
}
if (partial) console.warn(`same-quarter: ${partial} week(s) still partial after retries; re-run to cover them`);
const prev = (() => { try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return { rows: {} }; } })();
const rows = { ...(prev.rows ?? {}) };
const list = [...syms].sort();
let ok = 0, none = 0, failed = 0;
for (let i = 0; i < list.length; i += 4) {
  await Promise.all(list.slice(i, i + 4).map(async (s) => {
    try {
      const d = await getJson(`https://api.nasdaq.com/api/company/${encodeURIComponent(s)}/earnings-surprise`);
      const t = (d?.data?.earningsSurpriseTable?.rows ?? []).map((r) => ({ date: nqDate(r.dateReported), period: period(r.fiscalQtrEnd) }));
      const sq = sameQuarterOf(t);
      if (sq) { rows[s] = sq; ok++; } else { delete rows[s]; none++; }
    } catch { failed++; }
  }));
  await sleep(400);
}
const sorted = Object.fromEntries(Object.keys(rows).sort().map((k) => [k, rows[k]]));
writeFileSync(FILE, JSON.stringify({ asOf: today, rows: sorted }, null, 1) + "\n");
console.log(`same-quarter: ${list.length} companies read, ${ok} dated, ${none} without a same-quarter report, ${failed} failed; ${Object.keys(sorted).length} entries`);
