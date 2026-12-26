// 0224: companies that left the public market (acquired, delisted, deregistered) or trade under a new ticker. Finnhub's
// feed keeps projecting reports for them (Confluent, bought in March 2026, sat on the February 2027 calendar), and its
// last quote reads like today's move. `npm run settle:delisted` (scripts/settle-delisted.ts) reads every universe
// symbol's EDGAR submissions offline (EDGAR is never a runtime host) and writes `data/delisted.json`; the worker drops
// rows after the stop day, and the sheet says the company stopped trading instead of projecting a report.
import { tradingDaysSince } from "./pending";
import type { TickerResponse } from "./types";

/** A symbol that stopped trading. `day`: the stop day (the merger's 8-K for an acquisition, else the Form 25 or 15). */
export interface Gone { day: string; form: string; reason: "acquired" | "delisted" | "deregistered"; name?: string }
/** A symbol whose company now files (and trades) under another ticker (ZI → GTM). */
export interface Renamed { renamed: string; name?: string }
export type DelistedEntry = Gone | Renamed;
export interface DelistedFile { _readme?: string; asOf: string; symbols: Record<string, DelistedEntry> }

/** 0228: the company's name as the universe had it when the entry was written. The weekly refresh drops a gone company
 *  from data/universe.json, so its lines can't take the name from there. */
export const delistedName = (file: DelistedFile, sym: string): string | undefined => file.symbols[sym]?.name;

/** 0228: the entries a full `settle:delisted` run keeps as they are: symbols that already left the universe (it only
 *  re-reads universe symbols, and would otherwise forget AES and TECH a week after the refresh drops them). */
export function keepDropped(old: DelistedFile["symbols"], universe: ReadonlySet<string>): DelistedFile["symbols"] {
  return Object.fromEntries(Object.entries(old).filter(([s]) => !universe.has(s)));
}

/** Tickers SEC's map no longer lists, so their filer can't be found by ticker: the CIKs the 0224 sweep reads. */
export const GONE_CIK: Record<string, number> = { CFLT: 1699838, ROKU: 1428439, AES: 874761, LAZR: 1758057, ZI: 1794515 };

/** How far back a stop is looked for: older ones are long out of the feed and the universe. */
export const DELIST_LOOKBACK_DAYS = 400;
/** A Form 25 (or 15) counts with a delisting 8-K within this many days after it. */
const FOLLOW_DAYS = 60;

const DEREG = /^15-(12B|12G|15D)$/;
const isForm25 = (f: string) => f === "25" || f === "25-NSE";
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

interface Filing { form: string; day: string; items: string[] }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function filingsOf(sub: any, today: string): Filing[] {
  const r = sub?.filings?.recent;
  if (!r || !Array.isArray(r.form)) return [];
  const out: Filing[] = [];
  for (let i = 0; i < r.form.length; i++) {
    const day = String(r.filingDate?.[i] ?? "");
    if (!day || day > today || days(day, today) > DELIST_LOOKBACK_DAYS) continue;
    out.push({ form: String(r.form[i]), day, items: String(r.items?.[i] ?? "").split(",").map((s) => s.trim()).filter(Boolean) });
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/**
 * Whether `sym` left the market, from its filer's EDGAR submissions (`sub`, data.sec.gov/submissions/CIK….json).
 * `inSecMap`: SEC's company_tickers.json still lists `sym`.
 * - Never, while SEC's map AND the filer's own `tickers` still name `sym`: the ticker is still this company's. That rules out
 *   a holding-company reorganisation (ONEOK's 8-K12B, Sep 2026: a Form 25 and 15 for the old shares, trading on as OKE)
 *   and a debt-only Form 25 (KO's notes) even beside an unrelated 3.01. A deal that just closed is caught by the next
 *   sweep, once SEC drops the ticker: never hide a company that still trades.
 * - Acquired: an 8-K (not an 8-K12B successor filing) with item 2.01 (deal completed) and 3.01 (delisting notice),
 *   followed by a Form 25 or 15 within 60 days. Stop day: the 8-K's.
 * - Delisted: an 8-K with item 3.01, a Form 25 within 60 days, and either a Form 15 after it or the ticker gone from the
 *   filer's own `tickers`. Stop day: the Form 25's. (A 3.01 for a missed listing rule, or a move to another exchange,
 *   isn't followed by a Form 15, and the ticker stays.)
 * - Deregistered: no 3.01, but a Form 15 and the ticker gone from both SEC's map and the filer's `tickers`.
 * - Renamed: none of those, SEC's map dropped `sym`, and the filer lists another ticker.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function classifyDelisting(sym: string, sub: any, inSecMap: boolean, today: string): DelistedEntry | null {
  if (!sub) return null;
  const tickers: string[] = Array.isArray(sub.tickers) ? sub.tickers.map((t: unknown) => String(t).toUpperCase()) : [];
  // EDGAR writes share classes with a dash (BRK-B); the universe with a dot (BRK.B).
  const listed = tickers.includes(sym) || tickers.includes(sym.replace(".", "-"));
  if (inSecMap && listed) return null;
  const fs = filingsOf(sub, today);
  const after = (d: string, test: (f: Filing) => boolean) => fs.find((f) => f.day >= d && days(d, f.day) <= FOLLOW_DAYS && test(f));
  for (const k of [...fs].reverse()) {
    if ((k.form !== "8-K" && k.form !== "8-K/A") || !k.items.includes("3.01")) continue;
    const f25 = after(k.day, (f) => isForm25(f.form));
    const f15 = after(k.day, (f) => DEREG.test(f.form));
    if (k.items.includes("2.01") && (f25 || f15)) {
      return { day: k.day, form: (f15 ?? f25)!.form, reason: "acquired" };
    }
    if (f25 && (after(f25.day, (f) => DEREG.test(f.form)) || !listed)) return { day: f25.day, form: f25.form, reason: "delisted" };
  }
  if (!inSecMap && !listed) {
    const f15 = [...fs].reverse().find((f) => DEREG.test(f.form));
    if (f15) return { day: f15.day, form: f15.form, reason: "deregistered" };
    // The common share's ticker, not a preferred or warrant one (GTM, not GTM-PA).
    const common = tickers.find((t) => !/-/.test(t)) ?? tickers[0];
    if (common) return { renamed: common };
  }
  return null;
}

export const isGone = (e: DelistedEntry | undefined): e is Gone => !!e && "day" in e;

/** The stop for `sym`, if it stopped trading. */
export const goneOf = (file: DelistedFile, sym: string): Gone | null => { const e = file.symbols[sym]; return isGone(e) ? e : null; };
/** The ticker `sym`'s company trades under now, if it was renamed. */
export const renamedTo = (file: DelistedFile, sym: string): string | null => { const e = file.symbols[sym]; return e && "renamed" in e ? e.renamed : null; };

/** A report row for `sym` dated after it stopped trading: the feed's projection for a company that's gone. */
export const goneRow = (file: DelistedFile, sym: string, date: string) => { const g = goneOf(file, sym); return !!g && !!date && date > g.day; };

/** Calendar events without the rows of companies that had stopped trading by then. */
export function withoutGone<E extends { s: string; d: string }>(events: E[], file: DelistedFile): E[] {
  return events.some((e) => goneRow(file, e.s, e.d)) ? events.filter((e) => !goneRow(file, e.s, e.d)) : events;
}

const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The sheet's and the unfurl's line for a company that's gone: "Bio-Techne stopped trading on Dec 2, 2026 (acquired)." */
export function goneNote(name: string, g: Gone): string {
  const when = longDate(g.day);
  const how = g.reason === "acquired" ? `stopped trading on ${when} (acquired)`
    : g.reason === "delisted" ? `was delisted (its shares were removed from the exchange on ${when})`
    : `stopped reporting to the SEC (it deregistered its shares on ${when})`;
  return `${name} ${how}. There's no next report.`;
}

/** The line for a renamed ticker: "ZoomInfo now trades as GTM." */
export const renamedNote = (name: string, to: string) => `${name} now trades as ${to}. This page's ticker is its old one.`;

/** Trading days after which a quote's change is no longer "today's move" (0224). */
export const STALE_QUOTE_TRADING_DAYS = 5;

/** The quote's last trade (`asOf`, Unix seconds) as a New York day. */
export const quoteDay = (asOf: number) => asOf % 86_400 === 0
  // A halted or delisted stock's quote is stamped at midnight UTC of its last trading day (TECH: 1796083200 = Dec 1).
  ? new Date(asOf * 1000).toISOString().slice(0, 10)
  : new Date(asOf * 1000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** A quote whose last trade is more than 5 trading days before `today`: shown as "Last trade <date>", never with a change %. */
export const staleQuote = (asOf: number | null | undefined, today: string) =>
  !!asOf && asOf > 0 && tradingDaysSince(quoteDay(asOf), today) > STALE_QUOTE_TRADING_DAYS;

type Sheet = Pick<TickerResponse, "next" | "quote" | "read" | "warnings" | "setup"> & { gone?: TickerResponse["gone"]; fiscal?: TickerResponse["fiscal"] };

/**
 * The sheet as it should read for `sym` (applied to every copy, cached or fresh, so a sheet built before a stop is
 * corrected too): a company that stopped trading has no next report and only a last trade; a renamed ticker points to
 * its new one; any quote more than 5 trading days old is a last trade, with one warning.
 */
export function settleSheet<T extends Sheet>(d: T, sym: string, name: string, file: DelistedFile, today: string): T {
  const g = goneOf(file, sym), to = renamedTo(file, sym);
  const stale = !!d.quote && (!!g || staleQuote(d.quote.asOf, today));
  const quote = stale && d.quote ? { ...d.quote, stale: true as const } : d.quote;
  if (g) {
    const note = goneNote(name, g);
    // No trading, so no "setup into the print" either.
    const setup = { ...d.setup, score: null, grade: null, factors: [], trend: "No longer trading" };
    return { ...d, next: null, fiscal: undefined, quote, setup, gone: { note, day: g.day }, read: [note], warnings: d.warnings.filter((w) => !/^Upcoming date|^Live quote/.test(w)) };
  }
  const lastTrade = stale && d.quote ? `The last trade we have is from ${longDate(quoteDay(d.quote.asOf))}, so there's no live price or daily change.` : null;
  const warnings = lastTrade && !d.warnings.includes(lastTrade) ? [...d.warnings, lastTrade] : d.warnings;
  if (to) { const note = renamedNote(name, to); return { ...d, quote, warnings, gone: { note, to }, read: [note, ...d.read.filter((r) => r !== note)] }; }
  return stale ? { ...d, quote, warnings } : d;
}

/** The unfurl title for a gone company or a renamed ticker: "TECH: Bio-Techne stopped trading on Dec 2, 2026 (acquired) · Metaphases". */
export const goneTitle = (sym: string, g: NonNullable<TickerResponse["gone"]>) =>
  g.to ? `${sym} now trades as ${g.to} · Metaphases` : `${sym}: ${g.note.replace(/\. There's no next report\.$/, "")} · Metaphases`;

/** 0226: a pasted holding that stopped trading (`gone`) or trades under a new ticker (`to`), with Compass's line for it. */
export interface GoneHolding { s: string; line: string; gone?: Gone; to?: string }

/**
 * 0226: Compass's lines for pasted holdings in `data/delisted.json`, in paste order, one per symbol. `name` gives a
 * company's short name (the symbol itself when unknown). A gone holding has no reports to come; a renamed one points
 * to its new ticker, which Compass offers to swap in.
 */
export function goneHoldings(holdings: { s: string }[], file: DelistedFile, name: (s: string) => string): GoneHolding[] {
  const out: GoneHolding[] = [];
  for (const { s } of holdings) {
    if (out.some((o) => o.s === s)) continue;
    const g = goneOf(file, s), to = renamedTo(file, s);
    const n = name(s);
    const who = n && n !== s ? n : "This company";
    if (g) out.push({ s, gone: g, line: `${goneNote(who, g).replace(/ There's no next report\.$/, "")} It has no reports to come.` });
    else if (to) out.push({ s, to, line: `${who} now trades as ${to}.` });
  }
  return out;
}

/** 0226: the holdings with `from` replaced by `to` (merged into `to` if it's already held), order kept. */
export function renameHolding<H extends { s: string; v: number }>(holdings: H[], from: string, to: string): H[] {
  const out: H[] = [];
  for (const h of holdings) {
    const s = h.s === from ? to : h.s;
    const have = out.find((o) => o.s === s);
    if (have) have.v += h.v;
    else out.push({ ...h, s });
  }
  return out;
}
