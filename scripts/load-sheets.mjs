#!/usr/bin/env node
// 0246: the production load check. Run by hand, never in CI: it spends the free plan's budget for real users too.
//
//   node scripts/load-sheets.mjs [--n 100] [--conc 3] [--base https://mutaafaziz.com/metaphases] [--from OKTA]
//
// Fetches `n` ticker sheets from the universe (alphabetically, from `--from`), `conc` at a time, each cache-busted past
// the edge. The worker keeps its own copy of a sheet for 5 minutes, so a symbol nobody opened recently is built cold. It probes /api/health after every batch. It stops at the first Cloudflare 1102 (a 503 whose
// body is `error code: 1102`) and prints it. /api/health answers 503 without 1102 whenever a source is `ok:false`
// (Nasdaq down): that is not an outage. LESSONS 2026-12-30: never more than 3 at a time against production.
import fs from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg("n", 100)) || 100;
const CONC = Math.max(1, Math.min(3, Number(arg("conc", 3)) || 3));
const BASE = arg("base", "https://mutaafaziz.com/metaphases");
const FROM = arg("from", "");
const UA = { "User-Agent": "metaphases-load-check" };

const syms = Object.keys(JSON.parse(fs.readFileSync(new URL("../data/universe.json", import.meta.url)))).filter((s) => s >= FROM).slice(0, N);
const bust = () => `cb=${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const hit = async (path) => {
  const t0 = Date.now();
  try {
    const r = await fetch(`${BASE}${path}${path.includes("?") ? "&" : "?"}${bust()}`, { headers: UA });
    const body = await r.text();
    // 0246 bounce 1: curl gets "error code: 1102", but other clients can get Cloudflare's HTML page ("Error 1102",
    // "Worker exceeded resource limits"). Any non-JSON 503 counts: a worker 503 of its own is always JSON.
    const e1102 = r.status === 503 && (/1102|exceeded resource limits/i.test(body) || !body.trimStart().startsWith("{"));
    return { path, status: r.status, ms: Date.now() - t0, e1102, head: body.slice(0, 80).replace(/\s+/g, " ") };
  } catch (e) { return { path, status: 0, ms: Date.now() - t0, e1102: false, err: String(e) }; }
};

let ok = 0, other = 0, health = 0;
for (let i = 0; i < syms.length; i += CONC) {
  const batch = await Promise.all(syms.slice(i, i + CONC).map((s) => hit(`/api/ticker/${encodeURIComponent(s)}`)));
  const h = await hit("/api/health");
  health++;
  for (const r of [...batch, h]) {
    if (r.e1102) { console.log(`1102 on ${r.path} after ${ok} good sheets (${new Date().toISOString()}): ${r.head}. Stopping.`); process.exit(1); }
    if (r.path.startsWith("/api/ticker/")) r.status === 200 ? ok++ : (other++, console.log(`  ${r.path} ${r.status} ${r.err ?? r.head}`));
  }
  if ((i / CONC) % 10 === 0) console.log(`${Math.min(i + CONC, syms.length)}/${syms.length} sheets · health ${h.status} ${h.ms} ms`);
}
console.log(`done: ${ok} sheets 200, ${other} other, 0 × 1102, ${health} health probes all answered without 1102`);
