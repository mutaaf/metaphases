// 0205: writes the company's filed report habit into `data/settled-sessions.json` for every universe symbol, from
// EDGAR (data.sec.gov, read here offline; never a runtime host). For each company: its last four results 8-Ks (item
// 2.02), the acceptance time of each in New York time, and (for one accepted at or after 4:00 p.m. ET) the call time
// its press release names. Each filing the 0127 rule settles becomes an entry, but only for companies whose filings
// settle a habit (3 or more of the 4 on one side); a mixed company (TSLA, ABBV) gets nothing and keeps the feed's
// "projected". Hand-curated entries (a different source or a release route, 0204) are never overwritten.
//
// 0206: the same pass writes `data/report-dates.json`: each company's last REPORT_DATE_FILINGS results 8-K days (day,
// accession, acceptance minute ET), which date the sheet's reaction history when Nasdaq's past dates fail. `--dates-only`
// rewrites that file alone (no release reads, no settled-sessions changes).
//
// 0210: an 8-K accepted after 5:30 p.m. ET is dated by EDGAR the next business day. When its release is dated that day
// and names a call or webcast before 9:30 a.m. ET (PepsiCo, Danaher, Centene), it was a before-the-open report on the
// filing date: settled-sessions gets a `dateline` entry there, and report-dates stores [filing date, accession, minute,
// "bmo"]. A release dated the evening it was filed (Packaging Corp, Alliant) stays an evening filing.
//
// 0239: an 8-K accepted the morning (or days) after an evening release (Teradyne, UHS, NXP, Baker Hughes, Worthington
// Steel): when its `reportDate` is earlier than the acceptance day, the release is read, and a dateline before the
// acceptance day near `reportDate` (`eveningRelease`) is the report day. report-dates stores [release day, accession,
// minute, "eve"], settled-sessions gets nothing for that filing, and an earlier entry on it (the old next-day "bmo") is
// removed.
//
// Run: npm run settle:habits [-- --only UNH,PFE] [-- --dry] [-- --limit 50] [-- --dates-only]
// SEC asks automated clients for a User-Agent with a contact: set SEC_UA="name contact@domain" (a generic default is used).
import { readFileSync, writeFileSync } from "node:fs";
import { HABIT_FILINGS, SIDE_FILING_DAYS, eveningRelease, filingsHabit, preliminaryOnly, sideFiling, resultsFilingsAcross, eveningFiling, formatSettled, lateFiling, morningRelease, plainText, releaseCallTime, releaseDateline, releaseDocument, settledEntry, type MorningRelease, type ResultsFiling } from "../shared/edgarHabits";
import { validateSettled, type SettledSession, type SettledSessions } from "../shared/settledSessions";
import { CIK_OVERRIDE, NO_RESULTS_8K, secCiks, skipKind, type SkipKind } from "../shared/secCik";
import { REPORT_DATE_FILINGS_MAX, companyDatedSymbols, reportDatesToKeep, validateReportDates, type FiledReport, type ReportDatesFile } from "../shared/pastDates";

const FILE = new URL("../data/settled-sessions.json", import.meta.url);
const UNIVERSE = new URL("../data/universe.json", import.meta.url);
const DATES = new URL("../data/report-dates.json", import.meta.url);
const OVERRIDES = new URL("../data/date-overrides.json", import.meta.url);
// Results 8-Ks kept per company: shared/pastDates.ts `reportDatesToKeep` (six, or up to eight when a side 2.02 every
// quarter, Tesla's deliveries, would leave fewer than four reports: 0211).
const SKIPPED = new URL("../data/report-dates-skipped.json", import.meta.url);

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
// 0223: plus every company-dated report (date-overrides.json) within 45 days ahead or 14 behind, universe or not. Those
// outside the universe get report days only (data/report-dates.json); their settled sessions are left alone.
const companyDated = companyDatedSymbols(JSON.parse(readFileSync(OVERRIDES, "utf8")), today);
const extra = new Set(companyDated.filter((s) => !(s in universe)));
const only = arg("only")?.split(",").map((s) => s.trim().toUpperCase());
let symbols = (only ?? [...new Set([...Object.keys(universe), ...extra])]).sort();
if (arg("limit")) symbols = symbols.slice(0, Number(arg("limit")));

const tickers = (await (await sec("https://www.sec.gov/files/company_tickers.json"))?.json()) as Record<string, { cik_str: number; ticker: string }> | undefined;
if (!tickers) { console.error("settle-habits: couldn't read SEC's ticker map"); process.exit(1); }
const cikOf = new Map(Object.values(tickers).map((t) => [t.ticker.toUpperCase(), t.cik_str]));

const file = JSON.parse(readFileSync(FILE, "utf8")) as SettledSessions & { _readme?: string };
const report: string[] = [];
let added = 0, removed = 0, settledCos = 0;
const datesOnly = flag("dates-only");
const late: string[] = [];
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const datesFile: ReportDatesFile = (() => { try { return JSON.parse(readFileSync(DATES, "utf8")); } catch { return { dates: {} }; } })();
const dates: Record<string, FiledReport[]> = { ...datesFile.dates };
// 0221: why a universe symbol has no report days (foreign filer, no CIK, or a domestic CIK with no results 8-Ks).
const skippedFile: { asOf?: string; skipped?: Record<string, SkipKind> } = (() => { try { return JSON.parse(readFileSync(SKIPPED, "utf8")); } catch { return {}; } })();
const skipped: Record<string, SkipKind> = { ...skippedFile.skipped };
const flagged: string[] = [];
const skip = (sym: string, kind: SkipKind) => {
  skipped[sym] = kind;
  if (kind !== "foreign" && !NO_RESULTS_8K[sym]) flagged.push(`${sym}\t${kind === "no-cik" ? "no SEC CIK: deregistered, renamed or dropped from SEC's map? Add CIK_OVERRIDE or a NO_RESULTS_8K reason" : "mapped CIK files no results 8-Ks: check for a predecessor (PREDECESSOR_CIK), or add a NO_RESULTS_8K reason"}`);
};

for (const sym of symbols) {
  const ciks = secCiks(sym, cikOf);
  const cik = ciks[0];
  if (!cik) { report.push(`${sym}\t—\tno SEC CIK (foreign filer or renamed)`); skip(sym, "no-cik"); continue; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const subs: { cik: number; submissions: any }[] = [];
  for (const c of ciks) {
    const sub = await sec(`https://data.sec.gov/submissions/CIK${String(c).padStart(10, "0")}.json`);
    const subJson = sub ? await sub.json().catch(() => { failed++; return null; }) : null;
    if (subJson) subs.push({ cik: c, submissions: subJson });
  }
  // 0221: a hand-mapped CIK must still claim the ticker.
  if (CIK_OVERRIDE[sym] === cik && cikOf.get(sym) && cikOf.get(sym) !== cik) report.push(`${sym}\t—\tSEC's map now gives ${sym} to CIK ${cikOf.get(sym)}; CIK_OVERRIDE keeps ${cik}: check which is right`);
  if (CIK_OVERRIDE[sym] === cik && subs[0]?.cik === cik && !(subs[0].submissions?.tickers ?? []).includes(sym)) report.push(`${sym}\t—\tCIK_OVERRIDE ${cik} no longer lists ${sym} in its submissions: check it`);
  const filerOf = new Map<string, number>();
  const candidates = resultsFilingsAcross(subs, today, REPORT_DATE_FILINGS_MAX + 2);
  for (const f of candidates) filerOf.set(f.filing, f.cik);
  const at = (f: ResultsFiling) => filerOf.get(f.filing) ?? cik;
  const releaseText = async (f: ResultsFiling): Promise<string | undefined> => {
    const idx = await sec(`https://www.sec.gov/Archives/edgar/data/${at(f)}/${f.filing.replace(/-/g, "")}/index.json`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const names: string[] = idx ? ((await idx.json().catch(() => null)) as any)?.directory?.item?.map((x: any) => String(x.name)) ?? [] : [];
    const doc = releaseDocument(names, f.primaryDocument);
    const html = doc ? await sec(`https://www.sec.gov/Archives/edgar/data/${at(f)}/${f.filing.replace(/-/g, "")}/${doc}`) : null;
    return html ? plainText(await html.text()) : undefined;
  };
  // 0206: of two 2.02s closer than a quarter, drop the side filing (`sideFiling`: a preliminary one beside the release, or
  // a deal 8-K beside plain results, as Nike's Jun 23 CFO 8-K a week before its Jun 30 results). A pair it can't
  // tell apart stays, and the sheet leaves that stretch undated.
  const dn = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
  const prelim = new Map<string, boolean>();
  const isPrelim = async (f: ResultsFiling) => {
    if (!prelim.has(f.filing)) {
      const doc = f.primaryDocument ? await sec(`https://www.sec.gov/Archives/edgar/data/${at(f)}/${f.filing.replace(/-/g, "")}/${f.primaryDocument}`) : null;
      prelim.set(f.filing, doc ? preliminaryOnly(plainText(await doc.text()), f.day) : false);
    }
    return prelim.get(f.filing)!;
  };
  const dropped = new Set<string>();
  for (let i = 0; i + 1 < candidates.length; i++) {
    const a = candidates[i], b = candidates[i + 1];
    if (dn(a.day) - dn(b.day) >= SIDE_FILING_DAYS) continue;
    const [pa, pb] = [await isPrelim(a), await isPrelim(b)];
    const side = sideFiling(a, b, pa, pb);
    if (side && !dropped.has(side.filing)) { dropped.add(side.filing); report.push(`${sym}\t${side.day}\tside 2.02 dropped (${pa !== pb ? "preliminary" : "deal 8-K, item 1.01"}: ${side.filing})`); }
  }
  const kept = candidates.filter((f) => !dropped.has(f.filing));
  const recent: ResultsFiling[] = kept.slice(0, reportDatesToKeep(kept.map((f) => f.day))).map(({ cik: _c, agreement: _a, ...f }) => f);
  // 0210: each late filing's release, read once (the dates file and the habit both use it). In --dates-only, a late
  // filing keeps the session the last full run stored for the same accession.
  const morning = new Map<string, MorningRelease>();
  const texts = new Map<string, string | undefined>();
  const prior = new Map((datesFile.dates[sym] ?? []).map((x) => [x[1], x]));
  for (const f of recent) {
    if (!lateFiling(f) || datesOnly) continue;
    const t = await releaseText(f);
    texts.set(f.filing, t);
    const m = t ? morningRelease(f, t) : undefined;
    // Review: only what the settled-sessions gate accepts too (a holiday gap it rejects stores nothing either).
    if (m && settledEntry(at(f), f, undefined, m)) morning.set(f.filing, m);
  }
  // 0239: each filing whose reportDate is before its acceptance day: an evening release filed the next morning?
  const eve = new Map<string, string>();
  const unread = new Set<string>();
  for (const f of recent) {
    if (morning.has(f.filing) || !f.reportDate || f.reportDate >= f.day) continue;
    const priorEve = prior.get(f.filing);
    if (datesOnly) { if (priorEve?.[3] === "eve") eve.set(f.filing, priorEve[0]); continue; }
    const t = texts.has(f.filing) ? texts.get(f.filing) : await releaseText(f);
    texts.set(f.filing, t);
    const d = t ? eveningRelease(f, t) : priorEve?.[3] === "eve" ? priorEve[0] : undefined;
    if (d) eve.set(f.filing, d);
    // Review: a release we couldn't read leaves the filing unsettled (a failed read must not bring the next-day bmo back).
    else if (!t) unread.add(f.filing);
  }
  if (eve.size) {
    const list = file[sym];
    const gone = (list ?? []).filter((e) => eve.has(e.filing) && /^settle:habits/.test(e.note ?? ""));
    if (list && gone.length) { file[sym] = list.filter((e) => !gone.includes(e)); if (!file[sym].length) delete file[sym]; removed += gone.length; }
    report.push(`${sym}\tevening releases (0239): ${[...eve].map(([acc, d]) => `${d} (${acc})`).join(", ")}${gone.length ? `\t-${gone.length} settled` : ""}`);
  }
  if (recent.length) delete skipped[sym];
  // Review: classify only when every CIK answered; a half-read company (SYY's old CIK failing) is no evidence.
  else if (subs.length === ciks.length) { skip(sym, skipKind(subs.map((x) => x.submissions), today)); }
  if (recent.length) dates[sym] = recent.map((f): FiledReport => {
    // A release we couldn't read this run (or --dates-only) keeps the session the last run stored for that 8-K.
    const keep = (datesOnly || (texts.has(f.filing) && texts.get(f.filing) === undefined)) && prior.get(f.filing)?.[3] === "bmo" && f.filed;
    const m = morning.get(f.filing) ?? (keep ? { dateline: f.filed! } : undefined);
    const e = eve.get(f.filing);
    return m ? [m.dateline, f.filing, f.min, "bmo"] : e ? [e, f.filing, f.min, "eve"] : [f.day, f.filing, f.min];
  });
  if (datesOnly || !(sym in universe)) { report.push(`${sym}\t${recent.map((f) => `${f.day}${morning.has(f.filing) ? " bmo" : ""} ${hhmm(f.min)}`).join(", ")}${sym in universe ? "" : "\t(report days only: outside the universe, 0223)"}`); continue; }
  for (const f of recent) if (lateFiling(f)) late.push(`${sym}\t${f.day} ${hhmm(f.min)} → filed ${f.filed}\t${morning.has(f.filing) ? `bmo ${f.filed}\t"${morning.get(f.filing)!.quote}"` : `evening ${f.day}\t${texts.get(f.filing) ? `release dated ${releaseDateline(texts.get(f.filing)!) ?? "?"}` : "no release read"}`}`);
  const filings = recent.slice(0, HABIT_FILINGS);
  if (filings.length < 3) { report.push(`${sym}\t—\t${filings.length} results 8-Ks (6-K filer or new listing)`); continue; }
  const entries: (SettledSession | undefined)[] = [];
  for (const f of filings) {
    // 0239: the acceptance is the next morning's; the filing settles no session.
    if (eve.has(f.filing) || unread.has(f.filing)) { entries.push(undefined); continue; }
    const m = morning.get(f.filing);
    let call: string | undefined;
    if (!m && eveningFiling(f)) {
      const t = texts.has(f.filing) ? texts.get(f.filing) : await releaseText(f);
      call = t ? releaseCallTime(t, f.day) : undefined;
    }
    entries.push(settledEntry(at(f), f, call, m));
  }
  const habit = filingsHabit(entries);
  const times = filings.map((f, i) => `${entries[i]?.date ?? eve.get(f.filing) ?? f.day}${eve.has(f.filing) ? " eve" : ""} ${hhmm(f.min)}${entries[i] ? ` ${entries[i]!.hour}` : ""}`).join(", ");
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
if (flagged.length) console.log(`\nNo report days, and no reason on file (0221):\n${flagged.join("\n")}`);
if (late.length) console.log(`\nLate filings (accepted after 5:30 p.m. ET, 0210):\n${late.join("\n")}`);
console.log(`settle-habits: ${settledCos} of ${symbols.length} companies settle a habit; ${added} entries added, ${removed} removed (0239)`);
if (!flag("dry") && (added || removed) && !datesOnly) {
  writeFileSync(FILE, formatSettled(file));
}
const sortedDates = Object.fromEntries(Object.keys(dates).sort().map((k) => [k, dates[k]]));
// 0225: `asOf` says a full universe sweep ran that day. A partial run (`--only`, `--limit`) keeps the last full run's
// `asOf` and records its own day as `partialAsOf`: 0223's company-dated pass once moved `asOf` to Dec 24 while PAYX's
// Dec 22 results 8-K never landed, and the file looked fresh.
const partial = !!(only || arg("limit"));
const skippedAsOf = skippedFile.asOf;
// Review: a first partial run (no full one on file) claims no sweep: `asOf` stays unset.
const fullAsOf = partial ? datesFile.asOf : today;
const partialAsOf = partial ? today : undefined;
const outDates: ReportDatesFile = {
  _readme: "0206: each universe company's (and, 0223, each company-dated report's within 45 days ahead or 14 behind) last results 8-Ks (form 8-K, item 2.02), newest first, as [New York day, accession number, acceptance minute past New York midnight]. 0210: an 8-K accepted after 5:30 p.m. ET whose release is dated the next business day (EDGAR's filing date) and names a call or webcast before 9:30 a.m. ET that day is [filing date, accession, acceptance minute, \"bmo\"]: a before-the-open report on the filing date (PepsiCo, Danaher, Centene). 0239: an 8-K whose release is dated before its acceptance day (an evening release, the 8-K filed the next morning: Teradyne, UHS, NXP, Baker Hughes, Worthington Steel), its dateline within 3 days of EDGAR's reportDate, is [release day, accession, acceptance minute, \"eve\"]: the minute settles no session. Written by `npm run settle:habits` (scripts/settle-habits.ts) from EDGAR offline; EDGAR is never a runtime host. The sheet dates its reaction history from these only when Nasdaq's past dates fail and our own settled data (settled-sessions, settled-days) has nothing for that quarter (shared/pastDates.ts). Not every 2.02 filing is a results release (Tesla's deliveries): a quarter with two candidates stays undated unless the pattern repeats (0211: the earlier filing of each pair, in the other session, is the side one), and a company with a side filing every quarter keeps up to eight.",
  asOf: fullAsOf,
  ...(partialAsOf ? { partialAsOf } : {}),
  dates: sortedDates,
};
const dErrs = validateReportDates(outDates);
if (dErrs.length) { console.error(`settle-habits: report dates fail validateReportDates:\n${dErrs.join("\n")}`); process.exit(1); }
if (!flag("dry")) {
  const body = Object.entries(sortedDates).map(([k, v]) => `    ${JSON.stringify(k)}: [${v.map((x) => JSON.stringify(x)).join(", ")}]`).join(",\n");
  // Review: a full run also forgets symbols that have left the universe.
  const sk = Object.fromEntries(Object.keys(skipped).filter((k) => !dates[k] && (only || k in universe || extra.has(k))).sort().map((k) => [k, skipped[k]]));
  writeFileSync(SKIPPED, `${JSON.stringify({ _readme: "0221: universe symbols (and, 0223, company-dated reports within 45 days) `npm run settle:habits` found no results 8-Ks for, and why: foreign (6-K/20-F/40-F filer), no-cik (SEC's ticker map and shared/secCik.ts CIK_OVERRIDE both miss it), no-results-8k (a domestic CIK with no item 2.02 8-K in 400 days). Every no-cik and no-results-8k symbol needs a reason in shared/secCik.ts NO_RESULTS_8K, or a CIK fix (tests/unit/secCik0221.test.ts).", ...((partial ? skippedAsOf : today) ? { asOf: partial ? skippedAsOf : today } : {}), skipped: sk }, null, 2)}\n`);
  writeFileSync(DATES, `{\n  "_readme": ${JSON.stringify(outDates._readme)},\n${fullAsOf ? `  "asOf": ${JSON.stringify(fullAsOf)},\n` : ""}${partialAsOf ? `  "partialAsOf": ${JSON.stringify(partialAsOf)},\n` : ""}  "dates": {\n${body}\n  }\n}\n`);
}
