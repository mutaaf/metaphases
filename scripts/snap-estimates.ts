// 0158 bounce 2: writes `data/est-snapshots.json`, the committed pre-report bars every colo grades against first (see
// shared/estSnapshots.ts). It reads production's own calendar, cache-busted so reads land on different cache machines,
// for the last EST_HARVEST_DAYS and the next --ahead days (default 21): each unreported row's estimate before its
// print (the newest read wins until the day before), and each reported row a colo graded against its own snapshot
// (`pr: "s"`) that the file doesn't have yet. Two colos' different snapshots of one report are listed; the first stays
// (only before a bar is deployed: after that every colo answers with the committed bar).
//
// Run: npm run snap:est [-- --ahead 21] [-- --reads 4] [-- --dry]
// The Keeper runs it every run, with settle:days (agents/prompts/keeper.md). A builder may run it before a busy week.
import { readFileSync, writeFileSync } from "node:fs";
import { EST_HARVEST_DAYS, harvestSnapshots, pruneSnapshots, validateEstSnapshots, type EstSnapshotsFile } from "../shared/estSnapshots";
import type { EarningsEvent } from "../shared/types";

const FILE = new URL("../data/est-snapshots.json", import.meta.url);
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const flag = (k: string) => process.argv.includes(`--${k}`);
const BASE = arg("base") ?? "https://mutaafaziz.com/metaphases";
const READS = Number(arg("reads") ?? 4);
const AHEAD = Number(arg("ahead") ?? 21);

const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const nyToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = nyToday();

async function read(f: string, t: string): Promise<{ colo: string; events: EarningsEvent[] } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${BASE}/api/calendar?from=${f}&to=${t}&_r=${Math.random().toString(36).slice(2)}`, { headers: { "User-Agent": "metaphases-snap-estimates" } });
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { events: EarningsEvent[] };
      return { colo: (r.headers.get("cf-ray") ?? "").split("-")[1] ?? "?", events: body.events ?? [] };
    } catch { await sleep(2000 * (attempt + 1)); }
  }
  return null;
}

const file: EstSnapshotsFile = JSON.parse(readFileSync(FILE, "utf8"));
const report: string[] = [];
const conflicts: string[] = [];
let wrote = 0;
let silentWeeks = 0;
// Monday-to-Sunday chunks, as the client asks.
const start = addDays(today, -EST_HARVEST_DAYS);
for (let mon = addDays(start, 1 - new Date(start + "T12:00:00Z").getUTCDay()); mon <= addDays(today, AHEAD); mon = addDays(mon, 7)) {
  const sun = addDays(mon, 6);
  const colos = new Set<string>();
  let n = 0;
  for (let i = 0; i < READS; i++) {
    const r = await read(mon, sun);
    await sleep(300);
    if (!r) continue;
    colos.add(r.colo);
    for (const e of r.events) {
      const have = file.days[e.sd ?? e.d]?.[e.s];
      if (have && e.pr === "s" && (have.eE !== (e.eE ?? null) || have.rE !== (e.rE ?? null))) conflicts.push(`${e.sd ?? e.d} ${e.s}: file ${have.eE}/${have.rE}, ${r.colo} ${e.eE}/${e.rE}`);
    }
    n += harvestSnapshots(file, r.events, today).length;
  }
  wrote += n;
  if (!colos.size) silentWeeks++;
  report.push(`${mon} → ${sun}: ${n} entr${n === 1 ? "y" : "ies"} written, colos ${[...colos].join("/") || "none answered"}`);
}
pruneSnapshots(file, today);
const errs = validateEstSnapshots(file);
if (errs.length) { console.error(errs.slice(0, 20).join("\n")); process.exit(1); }
const days = Object.keys(file.days).sort();
// One day per line block, one symbol per line, sorted, so a review sees each bar.
// 0164: the run's day, so /api/health can tell a week with no reports from a missed run. Only when every week answered:
// a run that couldn't read production must not reset the health clock (review).
if (!flag("dry") && !silentWeeks) file.harvested = today;
if (silentWeeks) console.log(`${silentWeeks} week(s) never answered: \`harvested\` left at ${file.harvested ?? "none"}`);
const body = `{\n  "_readme": ${JSON.stringify(file._readme ?? "")},\n${file.harvested ? `  "harvested": ${JSON.stringify(file.harvested)},\n` : ""}  "days": {${days.length ? "\n" : ""}${days.map((d) => `    ${JSON.stringify(d)}: {\n${Object.keys(file.days[d]).sort().map((s) => `      ${JSON.stringify(s)}: ${JSON.stringify(file.days[d][s])}`).join(",\n")}\n    }`).join(",\n")}${days.length ? "\n  " : ""}}\n}\n`;
console.log(report.join("\n"));
if (conflicts.length) console.log(`colos with another snapshot (the file's stays):\n${[...new Set(conflicts)].join("\n")}`);
if (flag("dry")) console.log(`snap-estimates: dry run, ${wrote} entr${wrote === 1 ? "y" : "ies"} not written`);
else { writeFileSync(FILE, body); console.log(`snap-estimates: wrote ${wrote} entr${wrote === 1 ? "y" : "ies"}; the file holds ${days.length} day(s)`); }
