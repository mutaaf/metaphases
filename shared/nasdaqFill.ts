// 0148: a past day Finnhub has dropped (about a month back) is filled from Nasdaq's per-date calendar, which keeps
// years of dates. Before this, whether Oct 28 existed depended on which cache machine answered: the ones that had read
// it while Finnhub still had it kept a copy (98 reports), the rest said "our data feed no longer has reports", so the
// season strip flipped between "317 reports since Oct 28" and "192 since Nov 2" from one load to the next.
//
// Nasdaq's rows carry the consensus going in (`epsForecast`) and the reported EPS on that same basis (`eps`), no
// revenue and, for past days, no session ("time-not-supplied"). So a filled row is marked `ns`, its estimate is
// Nasdaq's (`pr: "n"`, 0058), its actual is kept only where Nasdaq judged it (0097), and its session is left unknown.
import { judgedDayEps } from "./compare";
import type { EarningsEvent, Session } from "./types";

const SESSION: Record<string, Session> = { "time-pre-market": "bmo", "time-after-hours": "amc" };
const MONTHS: Record<string, number> = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const figure = (v: unknown) => parseFloat(String(v ?? "").replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));

export interface FillRules {
  /** In the Metaphases universe. */
  tracked: (sym: string) => boolean;
  /** An untracked company big enough to show (the same gate the feed's rows go through), given Nasdaq's dollar cap. */
  admit: (sym: string, capUsd: number | undefined) => boolean;
  /** The company's estimates aren't in dollars (Nasdaq's pair is dollars per US share: `ec: "USD"`, 0097). */
  nonUsd: (sym: string) => boolean;
}

/** Whether Nasdaq's answer lists any company on the day at all (an empty or missing list: it can't give the day). */
export const nasdaqListsDay = (body: any): boolean => Array.isArray(body?.data?.rows) && body.data.rows.length > 0;

/**
 * Nasdaq's per-date payload as the calendar's rows for `day`. `q`/`y` are the calendar quarter of the period Nasdaq
 * says ended (`fiscalQuarterEnding`, "Sep/2026" → 3/2026): a matching key only, never printed as the company's own
 * fiscal quarter (sheets don't read `ns` rows, see `calendarRowNear`).
 */
export function nasdaqFillRows(body: any, day: string, rules: FillRules): EarningsEvent[] {
  const out: EarningsEvent[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(body?.data?.rows) ? body.data.rows : []) {
    const sym = typeof r?.symbol === "string" ? r.symbol.trim().toUpperCase().replace("/", ".") : "";
    if (!sym || seen.has(sym)) continue;
    const tracked = rules.tracked(sym);
    if (!tracked) {
      if (/[.\-]/.test(sym)) continue; // foreign share classes without logos, as the feed's rows
      const cap = figure(r?.marketCap);
      if (!rules.admit(sym, Number.isFinite(cap) && cap > 0 ? cap : undefined)) continue;
    }
    seen.add(sym);
    const f = figure(r?.epsForecast), a = figure(r?.eps), s = parseFloat(String(r?.surprise ?? ""));
    const eE = Number.isFinite(f) ? f : null;
    const eA = eE != null && Number.isFinite(a) && judgedDayEps(a, eE, Number.isFinite(s) ? s : null) ? a : null;
    const pe = /^([A-Z][a-z]{2})\/(\d{4})$/.exec(String(r?.fiscalQuarterEnding ?? "").trim());
    const m = pe ? MONTHS[pe[1]] : undefined;
    out.push({
      s: sym, d: day, h: SESSION[r?.time] ?? "",
      q: m ? Math.ceil(m / 3) : 0, y: pe ? Number(pe[2]) : 0,
      eE, eA, rE: null, rA: null, t: tracked ? 1 : 0,
      pr: "n", ns: 1,
      ...(tracked && rules.nonUsd(sym) ? { ec: "USD" as const } : {}),
    });
  }
  return out;
}
