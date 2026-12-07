// 0146: how old the committed, weekly-refreshed data files are. Compass said "top 10 holdings as of 2026-11-01" for
// five weeks because the refresh PR never landed; /api/health now says so, so agents and the operator see it first.

/** The weekly refresh runs every Sunday; past 10 days at least one run has failed to land. */
export const STALE_DATA_DAYS = 10;

export interface DataAge { name: string; asOf: string | null; ageDays: number | null; stale: boolean }

const DAY = /^(\d{4}-\d{2}-\d{2})/;

/** The universe's `mcAt` is the last close before the run (`universe_px.py`): Friday for a Sunday run, Thursday
 *  when Friday is a holiday. It lags the run date by up to 3 days, so it gets that much more room. */
export const UNIVERSE_STAMP_LAG_DAYS = 3;

/** Age in whole days of `asOf` (a date or timestamp) on `today` (YYYY-MM-DD). Stale past `STALE_DATA_DAYS + lag`.
 *  No readable date counts as stale. */
export function dataAge(name: string, asOf: string | undefined | null, today: string, lag = 0): DataAge {
  const d = typeof asOf === "string" ? DAY.exec(asOf)?.[1] : undefined;
  const t = d ? Date.parse(`${d}T00:00:00Z`) : NaN;
  if (!d || Number.isNaN(t)) return { name, asOf: null, ageDays: null, stale: true };
  const ageDays = Math.round((Date.parse(`${today}T00:00:00Z`) - t) / 86400000);
  return { name, asOf: d, ageDays, stale: ageDays > STALE_DATA_DAYS + lag };
}

/** The latest `mcAt` stamp in the universe: the day of its last market-cap refresh. */
export function newestStamp(universe: Record<string, { mcAt?: string }>): string | undefined {
  let best: string | undefined;
  for (const k in universe) { const s = universe[k]?.mcAt; if (typeof s === "string" && (!best || s > best)) best = s; }
  return best;
}

export function dataFreshness(holdings: { asOf?: string }, universe: Record<string, { mcAt?: string }>, today: string): DataAge[] {
  return [dataAge("etf_holdings", holdings?.asOf, today), dataAge("universe", newestStamp(universe), today, UNIVERSE_STAMP_LAG_DAYS)];
}

/** The `/api/health` fields: every file's age, plus `stale` naming the old ones (left out when there are none). */
export function healthData(holdings: { asOf?: string }, universe: Record<string, { mcAt?: string }>, today: string): { data: DataAge[]; stale?: string[] } {
  const data = dataFreshness(holdings, universe, today);
  const stale = data.filter((x) => x.stale).map((x) => x.name);
  return stale.length ? { data, stale } : { data };
}
