// 0197: /api/health said nasdaq ok while most uncached sheets warned "Past report dates unavailable". The probe read AAPL
// only, and AAPL's answer sits in Cloudflare's fetch cache, so it stayed green through the outage. Now the probe reads a
// symbol that rotates every five minutes, and the worker counts its own recent uncached sheet reads (in memory, never stored).

/** The symbol the five-minute health bucket reads: never AAPL (the hot one), never a share-class ticker Nasdaq spells differently. */
export function nasdaqProbeSymbol(symbols: string[], bucket: number): string {
  const pool = symbols.filter((s) => s !== "AAPL" && /^[A-Z]+$/.test(s)).sort();
  if (!pool.length) return "MSFT";
  return pool[((bucket % pool.length) + pool.length) % pool.length];
}

export type SheetRead = { at: number; ok: boolean; sym?: string; error?: string };

/** How many reads the memo keeps, how far back the verdict looks, and how many failures it takes. */
export const SHEET_READS_KEPT = 10;
export const SHEET_READS_WINDOW_MS = 30 * 60 * 1000;
export const SHEET_READS_MIN_FAILED = 3;

/** Keep the newest reads only (mutates and returns the list). */
export function noteSheetRead(list: SheetRead[], r: SheetRead): SheetRead[] {
  list.push(r);
  if (list.length > SHEET_READS_KEPT) list.splice(0, list.length - SHEET_READS_KEPT);
  return list;
}

/**
 * The `nasdaq_sheets` source: null with no uncached read in the last 30 minutes (nothing to say). Otherwise ok unless at
 * least 3 companies, and at least half of those read, failed (each company counted once, by its newest read). The error says how many and the newest failure's kind (a status or a timeout).
 */
export function sheetReadsSource(list: SheetRead[], now: number): { name: "nasdaq_sheets"; ok: boolean; reads: number; failed: number; error?: string } | null {
  // Review: one company read again and again (a kid toggling ranges while Nasdaq refuses that symbol) counts once, keeping
  // its newest outcome, so a single symbol can't turn health red.
  const newest = new Map<string, SheetRead>();
  list.forEach((r, i) => { if (now - r.at <= SHEET_READS_WINDOW_MS && r.at <= now) newest.set(r.sym ?? `#${i}`, r); });
  const recent = [...newest.values()];
  if (!recent.length) return null;
  const bad = recent.filter((r) => !r.ok);
  const down = bad.length >= SHEET_READS_MIN_FAILED && bad.length * 2 >= recent.length;
  const out: { name: "nasdaq_sheets"; ok: boolean; reads: number; failed: number; error?: string } = { name: "nasdaq_sheets", ok: !down, reads: recent.length, failed: bad.length };
  if (down) out.error = `${bad.length} of the last ${recent.length} uncached sheet reads got no past report dates (${bad[bad.length - 1].error ?? "error"})`;
  return out;
}

/** A failed read's kind in a few words: Nasdaq's status, a timeout, a refused connection or an unreadable body. */
export function readFailure(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/^api\.nasdaq\.com \d{3}$/.test(m)) return m;
  if (e instanceof SyntaxError) return "unreadable answer";
  if (/timeout|timed out|abort/i.test(m) || (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError") return "timeout";
  return m.slice(0, 60) || "no answer";
}
