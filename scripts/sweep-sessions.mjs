#!/usr/bin/env node
// 0184: list every calendar row whose session its company's own results 8-Ks contradict, so a season can be swept in
// one command. Sandbox only (EDGAR is not a runtime host): reads production's /api/calendar for a range, then each
// symbol's last four item 2.02 8-Ks on data.sec.gov, and compares their acceptance times (ET) with the row's `h`.
// The 0127 rule: accepted on the report day before 9:30 a.m. ET is before the open; at or after 4 p.m. is after the
// close only with a same-day evening call (not checked here, so it's reported as "evening"); anything else settles nothing.
//
//   node scripts/sweep-sessions.mjs 2027-01-11 2027-01-22 [--all]
//
// Prints one line per contradiction (or every timed row with --all) and exits 1 if any row contradicts its filings.
// SEC asks automated clients for a descriptive User-Agent; set SEC_UA to your own if you run this often.
const [from, to] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const all = process.argv.includes("--all");
if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? "")) {
  console.error("usage: node scripts/sweep-sessions.mjs FROM TO [--all]   (dates YYYY-MM-DD)");
  process.exit(2);
}
const SITE = process.env.SITE ?? "https://mutaafaziz.com/metaphases";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const SEC_UA = process.env.SEC_UA ?? "metaphases-sweep sweep@example.com"; // SEC wants "name contact"; set your own
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = async (url, ua) => {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" } });
    if (r.ok) return r.json();
    if (r.status !== 429 && r.status < 500) throw new Error(`${r.status} ${url}`);
    await sleep(2000 * (i + 1));
  }
  throw new Error(`gave up on ${url}`);
};
const etClock = (utc) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(utc));
  const p = (t) => parts.find((x) => x.type === t)?.value ?? "";
  return { day: `${p("year")}-${p("month")}-${p("day")}`, min: +p("hour") * 60 + +p("minute"), hhmm: `${p("hour")}:${p("minute")}` };
};
const kind = (min) => (min < 570 ? "bmo" : min >= 960 ? "evening" : "market hours");

const cal = await getJson(`${SITE}/api/calendar?from=${from}&to=${to}`, BROWSER);
// 0180: a contested row is served Time TBD (`h: ""`) with the feed's session in `fh`: sweep the feed's claim too.
const rows = (cal.events ?? []).map((e) => (e.h || !e.fh ? e : { ...e, h: e.fh })).filter((e) => e.h === "bmo" || e.h === "amc" || all);
const tickers = await getJson("https://www.sec.gov/files/company_tickers.json", SEC_UA);
const cik = Object.fromEntries(Object.values(tickers).map((t) => [t.ticker.toUpperCase().replace("-", "."), String(t.cik_str).padStart(10, "0")]));

let bad = 0;
for (const e of rows) {
  const id = cik[e.s] ?? cik[e.s.replace(".", "-")];
  if (!id) { if (all) console.log(`${e.d} ${e.s.padEnd(6)} h=${e.h || "—"}  no CIK (foreign filer?)`); continue; }
  await sleep(150); // SEC's fair-access limit is 10 requests a second
  let sub;
  try { sub = await getJson(`https://data.sec.gov/submissions/CIK${id}.json`, SEC_UA); } catch (err) { console.log(`${e.d} ${e.s.padEnd(6)} couldn't read EDGAR (${err.message})`); continue; }
  const f = sub.filings?.recent ?? {};
  const filings = [];
  for (let i = 0; i < (f.form?.length ?? 0) && filings.length < 4; i++) {
    if (f.form[i] !== "8-K" || !String(f.items?.[i] ?? "").split(",").includes("2.02")) continue;
    const c = etClock(f.acceptanceDateTime[i]);
    filings.push({ day: c.day, at: c.hhmm, k: kind(c.min), filed: f.reportDate?.[i] || f.filingDate[i] });
  }
  if (!filings.length) { if (all) console.log(`${e.d} ${e.s.padEnd(6)} h=${e.h || "—"}  no item 2.02 8-Ks`); continue; }
  const kinds = new Set(filings.map((x) => x.k));
  const habit = kinds.size === 1 ? [...kinds][0] : "mixed";
  const contradicts = (e.h === "amc" && habit === "bmo") || (e.h === "bmo" && habit === "evening");
  if (contradicts) bad++;
  if (contradicts || all) console.log(`${e.d} ${e.s.padEnd(6)} h=${(e.h || "—").padEnd(3)} filings: ${habit.padEnd(12)} ${filings.map((x) => `${x.day} ${x.at}`).join(", ")}${contradicts ? "  ← CONTRADICTS" : ""}`);
}
console.log(`${rows.length} rows checked, ${bad} contradict their 8-Ks`);
process.exit(bad ? 1 : 0);
