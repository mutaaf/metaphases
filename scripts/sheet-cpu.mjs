#!/usr/bin/env node
// 0246: what a cold ticker sheet costs in workerd's CPU, locally, with every upstream mocked. Run by hand (Linux: it reads
// /proc), never in CI. Production's free plan allows 10 ms of CPU per request; a burst past it brings Cloudflare 1102.
//
//   node scripts/sheet-cpu.mjs [--n 250] [--from 100] [--nasdaq down|up] [--conc 1]
//
// It bundles the worker behind a shim (mocked upstreams with realistically sized payloads, an in-memory Cache API and,
// for --nasdaq down, a KV window document whose days are all older than 24 h: production's state after days of
// Nasdaq 520s), runs it in the `workerd` binary wrangler ships, then fetches `n` cold sheets and reads the workerd
// process's CPU time around each one from /proc/<pid>/task/*/schedstat. The numbers include the mocks and the local
// HTTP hop (see "trivial route"), and this machine is not Cloudflare's: compare runs of the same harness, before and
// after a change, a few times each (the noise is about ±1 ms).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg("n", 250)), FROM = Number(arg("from", 100)), CONC = Math.max(1, Number(arg("conc", 1)));
const NQ_DOWN = arg("nasdaq", "down") !== "up";
const PORT = 8890 + Math.floor(Math.random() * 100);
if (!fs.existsSync("/proc/self/task")) { console.error("sheet-cpu needs Linux (/proc)."); process.exit(2); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-cpu-"));
const shim = `
import worker from ${JSON.stringify(path.join(ROOT, "worker/index.ts"))};
import universe from ${JSON.stringify(path.join(ROOT, "data/universe.json"))} with { type: "json" };
const NQ_DOWN = ${NQ_DOWN};
// ── an in-memory Cache API (production's is native; this one costs a little JS) ──
const store = new Map();
const keyOf = (r) => (typeof r === "string" ? r : r.url);
Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
  async match(r) { const v = store.get(keyOf(r)); return v && v.exp > Date.now() ? new Response(v.b, { headers: v.h }) : undefined; },
  async put(r, res) { const m = /max-age=(\\d+)/.exec(res.headers.get("cache-control") || ""); store.set(keyOf(r), { b: await res.arrayBuffer(), h: [...res.headers], exp: Date.now() + (m ? +m[1] * 1000 : 0) }); },
  async delete(r) { return store.delete(keyOf(r)); },
} } });
// ── upstreams, sized like production's: Yahoo 2y daily (~37 KB), Finnhub metric=all (~170 KB) ──
const ts = Array.from({ length: 502 }, (_, i) => 1735000000 + i * 86400);
const px = ts.map((_, i) => +(100 + Math.sin(i) * 5 + i * 0.01).toFixed(6));
const yahoo = JSON.stringify({ chart: { result: [{ meta: { currency: "USD" }, timestamp: ts, events: {}, indicators: { quote: [{ open: px, high: px, low: px, close: px, volume: px.map((x) => Math.round(x * 1e5)) }], adjclose: [{ adjclose: px }] } }] } });
const series = () => Array.from({ length: 80 }, (_, i) => ({ period: \`\${2026 - Math.floor(i / 4)}-\${["03", "06", "09", "12"][i % 4]}-30\`, v: Math.random() }));
const metric = JSON.stringify({ metric: Object.fromEntries(Array.from({ length: 130 }, (_, i) => ["m" + i, Math.random()])), series: { quarterly: Object.fromEntries(["eps", "salesPerShare", "grossMargin", "operatingMargin", ...Array.from({ length: 40 }, (_, i) => "s" + i)].map((k) => [k, series()])) } });
const bytes = new Map();
const R = (s, init) => { let b = bytes.get(s); if (!b) { b = new TextEncoder().encode(s); if (s.length > 5000) bytes.set(s, b); } return new Response(b, init); };
const surprise = JSON.stringify({ data: { earningsSurpriseTable: { rows: [["Sep 2026", "10/28/2026"], ["Jun 2026", "07/29/2026"], ["Mar 2026", "04/29/2026"], ["Dec 2025", "01/28/2026"]].map(([f, d]) => ({ fiscalQtrEnd: f, dateReported: d, eps: 1.05, consensusForecast: "1.01", percentageSurprise: "3.96" })) } } });
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname.endsWith("finance.yahoo.com")) return R(yahoo);
  if (url.hostname === "api.nasdaq.com") return NQ_DOWN ? R("bad gateway", { status: 520 }) : url.pathname.includes("/calendar/") ? R('{"data":{"rows":null}}') : R(surprise);
  if (url.hostname === "api.stlouisfed.org") return R('{"release_dates":[]}');
  const p = url.pathname.replace("/api/v1/", ""), sym = url.searchParams.get("symbol");
  if (p === "calendar/earnings") return R(JSON.stringify({ earningsCalendar: sym ? [{ symbol: sym, date: "2027-01-28", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.1, epsActual: null, revenueEstimate: 1e9, revenueActual: null }, { symbol: sym, date: "2026-10-28", hour: "amc", quarter: 3, year: 2026, epsEstimate: 1.01, epsActual: 1.05, revenueEstimate: 1e9, revenueActual: 1.1e9 }] : [] }));
  if (p === "stock/earnings") return R(JSON.stringify([3, 2, 1, 0].map((q) => ({ period: \`2026-\${["03", "06", "09", "12"][q]}-30\`, quarter: q + 1, year: 2026, estimate: 1.01, actual: 1.05, surprisePercent: 3.96 }))));
  if (p === "stock/profile2") return R('{"name":"Co","country":"US","currency":"USD","marketCapitalization":44000,"finnhubIndustry":"Technology"}');
  if (p === "quote") return R('{"c":190.1,"d":1.2,"dp":0.64,"pc":188.9,"t":1798650000}');
  if (p === "stock/recommendation") return R(JSON.stringify(Array.from({ length: 24 }, () => ({ buy: 20, hold: 5, sell: 1, strongBuy: 10, strongSell: 0, period: "2026-12-01" }))));
  if (p === "stock/metric") return R(metric);
  return R("{}", { status: 404 });
};
// ── the KV window document as production held it after days of Nasdaq 520s: 14 days, all fetched 30 h ago ──
const syms = Object.keys(universe);
const nqDay = (d) => { let h = 0; for (let i = 0; i < 40; i++) h = (h * 31 + d.charCodeAt(i % 10) + i) >>> 0; const o = {}; const n = 150 + (h % 150); for (let i = 0; i < n; i++) o[i < 120 ? syms[(h + i * 7) % syms.length] : "X" + ((h + i) % 9999)] = ["bmo", "amc", ""][i % 3]; return o; };
let doc;
const kvDoc = () => (doc ??= JSON.stringify({ days: Object.fromEntries(Array.from({ length: 14 }, (_, k) => { const d = new Date(Date.UTC(2026, 11, 31 + k)).toISOString().slice(0, 10); const h = nqDay(d); return [d, { h, c: Object.fromEntries(Object.keys(h).filter((s) => s.startsWith("X")).map((s) => [s, 1234.5])), at: Date.now() - 30 * 3600_000 }]; })) }));
const kv = { get: async (k) => (NQ_DOWN && k === "nqw:v1" ? kvDoc() : null), put: async () => {} };
export default { fetch: (req, env, ctx) => worker.fetch(req, { ...env, SUPPORT: kv }, ctx) };
`;
fs.writeFileSync(path.join(dir, "shim.ts"), shim);
await build({ entryPoints: [path.join(dir, "shim.ts")], bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], conditions: ["workerd", "worker", "browser"], external: ["*.wasm", "cloudflare:*"], outfile: path.join(dir, "index.js"), logLevel: "error" });
fs.copyFileSync(path.join(ROOT, "node_modules/@resvg/resvg-wasm/index_bg.wasm"), path.join(dir, "resvg.wasm")); // embed paths are relative to the config
fs.writeFileSync(path.join(dir, "config.capnp"), `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = ( services = [ (name = "main", worker = .w), (name = "assets", worker = .a) ], sockets = [ (name = "http", address = "127.0.0.1:${PORT}", http = (), service = "main") ] );
const w :Workerd.Worker = ( modules = [ (name = "index.js", esModule = embed "index.js"), (name = "@resvg/resvg-wasm/index_bg.wasm", wasm = embed "resvg.wasm") ], compatibilityDate = "2026-07-30",
  bindings = [ (name = "FINNHUB_API_KEY", text = "k"), (name = "FRED_API_KEY", text = "k"), (name = "ASSETS", service = "assets") ] );
const a :Workerd.Worker = ( modules = [ (name = "a.js", esModule = "export default { fetch() { return new Response('<html><head></head><body></body></html>', { headers: { 'content-type': 'text/html' } }); } }") ], compatibilityDate = "2026-07-30" );
`);
const workerdMod = await import("workerd"); // the binary wrangler ships (its npm shim would leave an orphan behind)
const bin = typeof workerdMod.default === "string" ? workerdMod.default : workerdMod.default.default;
const wd = spawn(bin, ["serve", path.join(dir, "config.capnp")], { stdio: ["ignore", "ignore", "inherit"] });
const B = `http://127.0.0.1:${PORT}/metaphases`;
for (let i = 0; ; i++) { try { await fetch(`${B}/api/none`); break; } catch { if (i > 100) throw new Error(`workerd didn't start (${dir})`); await new Promise((ok) => setTimeout(ok, 100)); } }
const procOf = String(wd.pid);
const cpuMs = () => fs.readdirSync(`/proc/${procOf}/task`).reduce((t, d) => t + Number(fs.readFileSync(`/proc/${procOf}/task/${d}/schedstat`, "utf8").split(" ")[0]), 0) / 1e6;
const quiet = () => new Promise((ok) => setTimeout(ok, 25));

const universe = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, "data/universe.json"), "utf8")));
const list = universe.slice(FROM, FROM + N);
const per = [];
let bad = 0;
for (let i = 0; i < list.length; i += CONC) {
  const a = cpuMs();
  await Promise.all(list.slice(i, i + CONC).map(async (s) => { const r = await fetch(`${B}/api/ticker/${encodeURIComponent(s)}`); await r.text(); if (r.status !== 200) bad++; }));
  await quiet();
  per.push((cpuMs() - a) / Math.min(CONC, list.length - i));
}
const base = [];
for (let i = 0; i < 40; i++) { const a = cpuMs(); await (await fetch(`${B}/api/none${i}`)).text(); await quiet(); base.push(cpuMs() - a); }
wd.kill();
if (!process.env.KEEP) fs.rmSync(dir, { recursive: true, force: true });
const q = (xs, p) => [...xs].sort((x, y) => x - y)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const f = (x) => x.toFixed(1);
const mean = per.reduce((x, y) => x + y, 0) / per.length;
console.log(`${list.length} cold sheets (Nasdaq ${NQ_DOWN ? "down" : "up"}, ${CONC} at a time, ${bad} not 200), workerd CPU per sheet in ms:`);
console.log(`  first ${f(per[0])} · mean ${f(mean)} · p50 ${f(q(per, 0.5))} · p90 ${f(q(per, 0.9))} · p99 ${f(q(per, 0.99))} · max ${f(Math.max(...per))} · over 10 ms: ${per.filter((x) => x > 10).length}`);
console.log(`  trivial route (HTTP hop + routing): ${f(q(base, 0.5))} ms`);
