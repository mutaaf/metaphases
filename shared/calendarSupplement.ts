// Ticket 0024: Finnhub's day/range earnings calendar leaves out some tracked companies that its per-symbol
// query (`calendar/earnings?symbol=`, what the ticker sheet reads) does list: Toyota, Sony, Honda, Novo
// Nordisk, JD. They're foreign filers (or dotted share classes), and the range feed either lists them under
// their home listing (7203.T, NOVO B.CO, 9618.HK) or not at all. Two cheap repairs, both pure here:
//   1. aliases: a home-listing row is renamed to the tracked US symbol (no extra calls);
//   2. a supplement: for the ~64 tracked foreign/dotted names, the `symbol=` rows are kept in one small
//      cached document, refreshed a few symbols per request, and merged in when the range feed lacks them.
import type { EarningsEvent, Session } from "./types";
import { SHARE_CLASS, shareEps } from "./shareClass";
import { cmp } from "./clock";

export interface UniverseEntry { n: string; mc: number; c?: string; ec?: string; logo?: string }
export type Universe = Record<string, UniverseEntry>;

/** One symbol's upcoming rows from `symbol=`, already shaped as calendar events. */
/** `u: 1` once its EPS is in the tracked share's unit (0046); older BRK.B entries hold Class A figures. */
/** `f` (0111): the real fetch time; `at` is jittered for refresh scheduling, so documents from other colos compare by `f`. */
export interface SuppEntry { at: number; rows: EarningsEvent[]; u?: 1; f?: number }
export type SuppDoc = Record<string, SuppEntry>;

/** How long one symbol's `symbol=` answer is trusted before it's refreshed (12 h, per the ticket). */
export const SUPP_TTL_MS = 12 * 3600 * 1000;
/** At most this many `symbol=` calls per refresh: keeps us far inside Finnhub's 60/min and the CPU budget. */
export const SUPP_PER_REQUEST = 4;
/** At most one refresh per this many seconds per colo, however many visitors load the calendar (no stampede). */
export const SUPP_LOCK_S = 60;
/** Past rows kept from earlier answers: `symbol=` returns future dates only, so a report would vanish the day after. */
export const SUPP_KEEP_PAST_DAYS = 40;
/** `symbol=` is asked from this many days back to SUPP_AHEAD days ahead (it answers upcoming dates only). */
export const SUPP_BACK = 7, SUPP_AHEAD = 120;

const shift = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

/**
 * 0134: how a calendar range uses the supplement. "refresh": it reaches the dates `symbol=` answers (today − SUPP_BACK
 * on), so due names may be fetched. "read": it reaches only the past rows the document keeps (SUPP_KEEP_PAST_DAYS),
 * merged with no upstream call; before 0134 these ranges skipped the supplement, so a feed-dropped foreign filer's
 * report (JD, Nov 17) was missing from an older week on any colo whose ADS memo didn't hold it. null: neither.
 */
export function suppReach(from: string, to: string, today: string): "refresh" | "read" | null {
  if (from > shift(today, SUPP_AHEAD)) return null;
  if (to >= shift(today, -SUPP_BACK)) return "refresh";
  return to >= shift(today, -SUPP_KEEP_PAST_DAYS) ? "read" : null;
}

/** A Finnhub home-listing symbol: has an exchange suffix (7203.T, SAP.DE) or a share-class space (NOVO B.CO). */
const HOME_LISTING = /^[A-Z0-9][A-Z0-9 \-]*\.[A-Z]{1,3}$/;

/**
 * Home listing → tracked symbol, read from the universe's Finnhub logo file names (TM's logo is 7203.T.png).
 * Only exchange-suffixed names count, and never one that is itself a tracked symbol: renamed US tickers
 * (FB, SQ, BLL) can belong to someone else now. Only names with a known non-USD estimate currency (`ec`),
 * so a home-listing row's yen or kroner figures are always labelled as such (FERG.L, EFR.TO never alias).
 */
export function aliasMap(u: Universe): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [sym, v] of Object.entries(u)) {
    const m = /stock_logo\/([^/]+)\.png$/.exec(v.logo ?? "");
    const home = m?.[1];
    if (!home || home === sym || home in u || !HOME_LISTING.test(home) || !v.ec || v.ec === "USD") continue;
    out[home] = sym;
  }
  return out;
}

/** The names the range feed is known to drop: tracked companies outside the US, plus dotted share classes. Largest first. */
export function supplementSymbols(u: Universe): string[] {
  return Object.entries(u)
    .filter(([s, v]) => (v.c && v.c !== "US") || /[.\-]/.test(s))
    .sort((a, b) => (b[1].mc ?? 0) - (a[1].mc ?? 0))
    .map(([s]) => s);
}

/** Which symbols to refresh now: never-fetched first (in list order), then the oldest, at most `k`. */
export function staleSymbols(doc: SuppDoc, symbols: string[], now: number, k = SUPP_PER_REQUEST, ttl = SUPP_TTL_MS): string[] {
  const due = symbols.filter((s) => !doc[s] || now - doc[s].at >= ttl);
  return due.sort((a, b) => (doc[a]?.at ?? -1) - (doc[b]?.at ?? -1)).slice(0, k);
}

/**
 * A refreshed entry: the fresh answer, plus earlier rows dated before today that it no longer returns
 * (a report that just happened keeps its row, and gains results if a later answer has them).
 * `at` is jittered back by up to an hour so entries filled together don't all expire together.
 */
export function refreshEntry(prev: SuppEntry | undefined, fresh: EarningsEvent[], today: string, now: number, jitter = Math.random()): SuppEntry {
  const cut = new Date(Date.parse(today + "T12:00:00Z") - SUPP_KEEP_PAST_DAYS * 86400000).toISOString().slice(0, 10);
  const dates = new Set(fresh.map((r) => r.d));
  const kept = (prev?.rows ?? []).filter((r) => r.d < today && r.d >= cut && !dates.has(r.d));
  // `kept` comes from `prev`, so it's only in the new unit when `prev` was (dropUnscaled removes the rest).
  return { at: now - Math.floor(jitter * 3600 * 1000), rows: [...kept, ...fresh].sort((a, b) => cmp(a.d, b.d)), u: 1, f: now };
}

/** A cached doc without entries written before 0046's share-class scaling, so they are fetched again first. */
export function dropUnscaled(doc: SuppDoc): SuppDoc {
  const bad = Object.keys(SHARE_CLASS).filter((s) => doc[s] && !doc[s].u);
  if (!bad.length) return doc;
  const out = { ...doc };
  for (const s of bad) delete out[s];
  return out;
}

/** How many supplement names have never been fetched here: their calendar rows may be missing for now. */
export const unfetched = (doc: SuppDoc, symbols: string[]) => symbols.filter((s) => !doc[s]).length;

/** A raw Finnhub row as a tracked calendar event under `sym`. */
export const rowToEvent = (e: any, sym: string): EarningsEvent => ({
  s: sym, d: e.date, h: (e.hour || "") as Session, q: e.quarter, y: e.year,
  eE: shareEps(sym, e.epsEstimate ?? null), eA: shareEps(sym, e.epsActual ?? null), rE: e.revenueEstimate ?? null, rA: e.revenueActual ?? null, t: 1,
});

/** Finnhub's own listing for a tracked symbol, from its logo file name (TM → 7203.T, NWS → NWSA). */
export function homeListing(u: Universe, sym: string): string | undefined {
  const m = /stock_logo\/([^/]+)\.png$/.exec(u[sym]?.logo ?? "");
  return m?.[1] && m[1] !== sym ? m[1] : undefined;
}

/**
 * A `symbol=` answer for `sym`, kept to that company's rows: labelled `sym`, its home listing (Finnhub answers
 * an ADR query with the primary listing's label), or unlabelled. A row labelled as any other company is dropped.
 */
export function suppRows(sym: string, raw: any[], home?: string): EarningsEvent[] {
  const seen = new Set<string>();
  const out: EarningsEvent[] = [];
  for (const e of raw ?? []) {
    const label = e?.symbol;
    if (label && label !== sym && label !== home) continue;
    if (typeof e?.date !== "string" || seen.has(e.date)) continue;
    seen.add(e.date);
    out.push(rowToEvent(e, sym));
  }
  return out;
}

/**
 * Add supplement rows for symbols the range feed has no row for in [from, to], only on days that loaded
 * (a failed day stays unknown, never half-filled). When the feed has the symbol anywhere in the range,
 * the feed's row wins and nothing is added.
 */
export function mergeSupplement(events: EarningsEvent[], doc: SuppDoc, from: string, to: string, loaded: (day: string) => boolean, today?: string): EarningsEvent[] {
  const have = new Set(events.map((e) => e.s));
  const extra: EarningsEvent[] = [];
  // 0134 review: rows past the keep can return through mergeShared (KV, other colos); the line is suppReach's, so a
  // narrow read and a wide one agree at the edge too.
  const keep = today ? shift(today, -SUPP_KEEP_PAST_DAYS) : "";
  for (const [sym, entry] of Object.entries(doc)) {
    if (have.has(sym)) continue;
    for (const r of entry.rows) if (r.d >= from && r.d <= to && r.d >= keep && loaded(r.d)) extra.push(r);
  }
  return extra.length ? [...events, ...extra] : events;
}

/** Per symbol, the newer answer wins; symbols in either document are kept. */
export function mergeDocs(...docs: SuppDoc[]): SuppDoc {
  const out: SuppDoc = {};
  for (const d of docs) for (const [s, e] of Object.entries(d ?? {})) if (!out[s] || e.at >= out[s].at) out[s] = e;
  return out;
}

/** When an entry was really fetched (older entries carry only the jittered `at`). */
export const fetchedAt = (e: SuppEntry) => e.f ?? e.at;

/**
 * 0111: documents from different colos, merged. Per symbol the later *fetch* wins (not the jittered `at`), and it keeps
 * the other entry's rows dated before `today` that it lacks: `symbol=` returns future dates only, so a colo that
 * fetched a name fresh has no record of a report that just happened, and must not erase another colo's.
 */
export function mergeShared(today: string, ...docs: SuppDoc[]): SuppDoc {
  const out: SuppDoc = {};
  for (const d of docs) for (const [s, e] of Object.entries(d ?? {})) {
    const prev = out[s];
    if (!prev) { out[s] = e; continue; }
    const [win, lose] = fetchedAt(e) >= fetchedAt(prev) ? [e, prev] : [prev, e];
    const dates = new Set(win.rows.map((r) => r.d));
    const past = lose.rows.filter((r) => r.d < today && !dates.has(r.d));
    out[s] = past.length ? { ...win, rows: [...past, ...win.rows].sort((a, b) => cmp(a.d, b.d)) } : win;
  }
  return out;
}

/**
 * 0047: write refreshed entries without erasing anyone else's. The cache copy is re-read right before the
 * write and merged with what this request read earlier and what it just fetched, so a concurrent refresh (or a
 * cache node with an older copy) can't erase what this request saw. It narrows the race, not closes it:
 * the cache has no compare-and-swap, so the UI treats the count as progress, never as a failure. One document, not a key per symbol: ~64 cache reads per calendar request would eat the
 * subrequest budget.
 */
export async function commitSupp(store: { read(): Promise<SuppDoc>; write(d: SuppDoc): Promise<void> }, seen: SuppDoc, updates: SuppDoc, keep?: readonly string[]): Promise<SuppDoc> {
  const latest = await store.read().catch(() => ({}) as SuppDoc);
  const doc = mergeDocs(seen, latest, updates);
  // Names no longer on the supplement list are dropped, so stale rows can't linger forever.
  if (keep) { const k = new Set(keep); for (const s of Object.keys(doc)) if (!k.has(s)) delete doc[s]; }
  await store.write(doc);
  return doc;
}
