// 0205: writes the company's filed report habit into `data/settled-sessions.json` for every universe symbol, from
// EDGAR (data.sec.gov, read here offline; never a runtime host). For each company: its last four results 8-Ks (item
// 2.02), the acceptance time of each in New York time, and (for one accepted at or after 4:00 p.m. ET) the call time
// its press release names. Each filing the 0127 rule settles becomes an entry, but only for companies whose filings
// settle a habit (3 or more of the 4 on one side); a mixed company (TSLA, ABBV) gets nothing and keeps the feed's
// "projected". Hand-curated entries (a different source or a release route, 0204) are never overwritten.
//
// Run: npm run settle:habits [-- --only UNH,PFE] [-- --dry] [-- --limit 50]
// SEC asks automated clients for a User-Agent with a contact: set SEC_UA="name contact@domain" (a generic default is used).
import { readFileSync, writeFileSync } from "node:fs";
import { filingsHabit, eveningFiling, formatSettled, plainText, releaseCallTime, releaseDocument, resultsFilings, settledEntry } from "../shared/edgarHabits";
import { validateSettled, type SettledSession, type SettledSessions } from "../shared/settledSessions";

const FILE = new URL("../data/settled-sessions.json", import.meta.url);
const UNIVERSE = new URL("../data/universe.json", import.meta.url);
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const flag = (k: string) => process.argv.includes(`--${k}`);
const UA = process.env.SEC_UA ?? "metaphases-settle-habits admin@example.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// SEC's fair-access limit is 10 requests a second: stay well under it.
let last = 0, failed = 0;
// Review: a refusal (403 for the User-Agent, 429) is counted, never read as "no filings": the run fails loudly.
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
  console.error(`settle-habits: SEC read failed: ${url}`);
  return null;
}

const universe: Record<string, unknown> = JSON.parse(readFileSync(UNIVERSE, "utf8"));
const only = arg("only")?.split(",").map((s) => s.trim().toUpperCase());
let symbols = (only ?? Object.keys(universe)).sort();
if (arg("limit")) symbols = symbols.slice(0, Number(arg("limit")));

const tickers = (await (await sec("https://www.sec.gov/files/company_tickers.json"))?.json()) as Record<string, { cik_str: number; ticker: string }> | undefined;
if (!tickers) { console.error("settle-habits: couldn't read SEC's ticker map"); process.exit(1); }
const cikOf = new Map(Object.values(tickers).map((t) => [t.ticker.toUpperCase(), t.cik_str]));

const file = JSON.parse(readFileSync(FILE, "utf8")) as SettledSessions & { _readme?: string };
const report: string[] = [];
let added = 0, settledCos = 0;

for (const sym of symbols) {
  const cik = cikOf.get(sym) ?? cikOf.get(sym.replace(".", "-"));
  if (!cik) { report.push(`${sym}\t—\tno SEC CIK (foreign filer or renamed)`); continue; }
  const sub = await sec(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`);
  const filings = sub ? resultsFilings(await sub.json().catch(() => { failed++; return null; }), today) : [];
  if (filings.length < 3) { report.push(`${sym}\t—\t${filings.length} results 8-Ks (6-K filer or new listing)`); continue; }
  const entries: (SettledSession | undefined)[] = [];
  for (const f of filings) {
    let call: string | undefined;
    if (eveningFiling(f)) {
      const idx = await sec(`https://www.sec.gov/Archives/edgar/data/${cik}/${f.filing.replace(/-/g, "")}/index.json`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const names: string[] = idx ? ((await idx.json().catch(() => null)) as any)?.directory?.item?.map((x: any) => String(x.name)) ?? [] : [];
      const doc = releaseDocument(names, f.primaryDocument);
      const html = doc ? await sec(`https://www.sec.gov/Archives/edgar/data/${cik}/${f.filing.replace(/-/g, "")}/${doc}`) : null;
      call = html ? releaseCallTime(plainText(await html.text()), f.day) : undefined;
    }
    entries.push(settledEntry(cik, f, call));
  }
  const habit = filingsHabit(entries);
  const times = filings.map((f, i) => `${f.day} ${String(Math.floor(f.min / 60)).padStart(2, "0")}:${String(f.min % 60).padStart(2, "0")}${entries[i] ? ` ${entries[i]!.hour}` : ""}`).join(", ");
  if (!habit) { report.push(`${sym}\tmixed\t${times}`); continue; }
  settledCos++;
  const list = file[sym] ?? [];
  let n = 0;
  // Only the habit's side: a lone opposite filing would cancel the habit `settledHabit` reads (3 of 4 is the rule).
  for (const e of entries) if (e && e.hour === habit && !list.some((x) => x.date === e.date)) { list.push(e); n++; }
  if (n) { file[sym] = list; added += n; }
  report.push(`${sym}\t${habit}\t${times}${n ? `\t+${n}` : ""}`);
}

if (failed > Math.max(5, symbols.length / 50)) { console.error(`settle-habits: ${failed} SEC reads failed; nothing written (check SEC_UA and the rate)`); process.exit(1); }
const errs = validateSettled(file);
if (errs.length) { console.error(`settle-habits: the result fails validateSettled:\n${errs.join("\n")}`); process.exit(1); }
console.log(report.join("\n"));
console.log(`settle-habits: ${settledCos} of ${symbols.length} companies settle a habit; ${added} entries added`);
if (!flag("dry") && added) {
  writeFileSync(FILE, formatSettled(file));
}
