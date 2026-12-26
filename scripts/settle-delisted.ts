// 0224: writes `data/delisted.json`: every universe symbol whose company left the public market (acquired, delisted,
// deregistered) or now trades under a new ticker, from its EDGAR submissions (data.sec.gov, read here offline; never a
// runtime host). Rules: shared/delisted.ts `classifyDelisting`. A symbol SEC's map dropped and GONE_CIK doesn't name is
// listed at the end, so someone can look up its CIK.
//
// Run: npm run settle:delisted [-- --only CFLT,TECH] [-- --dry]
// SEC asks automated clients for a User-Agent with a contact: set SEC_UA="name contact@domain" (a generic default is used).
import { readFileSync, writeFileSync } from "node:fs";
import { classifyDelisting, GONE_CIK, keepDropped, type DelistedEntry, type DelistedFile } from "../shared/delisted";
import { secCiks } from "../shared/secCik";

const FILE = new URL("../data/delisted.json", import.meta.url);
const UNIVERSE = new URL("../data/universe.json", import.meta.url);
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const UA = process.env.SEC_UA ?? "metaphases-settle-delisted admin@example.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

let last = 0, failed = 0;
// SEC's fair-access limit is 10 requests a second: stay well under it. A refusal is counted, never read as "not gone".
async function sec(url: string): Promise<Response | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = last + 150 - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Encoding": "gzip, deflate" } });
      if (r.status === 404) return null;
      if (r.ok) return r;
      await sleep(1500 * (attempt + 1));
    } catch { await sleep(1500 * (attempt + 1)); }
  }
  failed++;
  console.error(`settle-delisted: SEC read failed: ${url}`);
  return null;
}

const universe: Record<string, { n?: string }> = JSON.parse(readFileSync(UNIVERSE, "utf8"));
const only = arg("only")?.split(",").map((s) => s.trim().toUpperCase());
const symbols = (only ?? Object.keys(universe)).sort();
const tickers = (await (await sec("https://www.sec.gov/files/company_tickers.json"))?.json()) as Record<string, { cik_str: number; ticker: string }> | undefined;
if (!tickers) { console.error("settle-delisted: couldn't read SEC's ticker map"); process.exit(1); }
const cikOf = new Map(Object.values(tickers).map((t) => [t.ticker.toUpperCase(), t.cik_str]));

const old: DelistedFile = (() => { try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return { asOf: today, symbols: {} }; } })();
// 0228: symbols the refresh already dropped from the universe aren't re-read, so their entries (and names) stay.
const found: Record<string, DelistedEntry> = only ? { ...old.symbols } : keepDropped(old.symbols, new Set(Object.keys(universe)));
const unknown: string[] = [];
for (const sym of symbols) {
  if (only) delete found[sym];
  const inSecMap = cikOf.has(sym) || cikOf.has(sym.replace(".", "-"));
  const cik = GONE_CIK[sym] ?? secCiks(sym, cikOf)[0];
  if (!cik) { unknown.push(sym); continue; }
  const r = await sec(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`);
  const e = classifyDelisting(sym, r ? await r.json() : null, inSecMap, today);
  if (e) { const name = universe[sym]?.n ?? old.symbols[sym]?.name; if (name) e.name = name; found[sym] = e; console.log(`${sym}: ${JSON.stringify(e)}`); }
}
if (failed) { console.error(`settle-delisted: ${failed} SEC read(s) failed; nothing written`); process.exit(1); }
const out: DelistedFile = {
  _readme: "0224: universe symbols whose company stopped trading (acquired, delisted, deregistered: `day` is the stop day) or trades under a new ticker (`renamed`), from EDGAR, with the universe's `name` for it (kept once the refresh drops the symbol, 0228). Written by `npm run settle:delisted` (shared/delisted.ts classifyDelisting). The worker drops their feed rows after `day` and the sheet says there's no next report.",
  asOf: today,
  symbols: Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1))),
};
if (unknown.length) console.log(`no CIK (add to GONE_CIK in shared/delisted.ts if it's a US filer): ${unknown.join(", ")}`);
if (process.argv.includes("--dry")) console.log(JSON.stringify(out, null, 2));
else writeFileSync(FILE, JSON.stringify(out, null, 2) + "\n");
