// 0133: the real range feed lists hundreds of small companies on every trading day, so a past trading day with no row
// at all is a dropped day (re-read), not a quiet one. Stubs that model only the rows under test add one tiny untracked
// company per weekday, the way the feed looks, so they keep testing what they were written for.
export function feedFill<T>(rows: T[], from: string, to: string): (T | Record<string, unknown>)[] {
  const out: (T | Record<string, unknown>)[] = [...rows];
  for (let d = from; d && d <= to; ) {
    const x = new Date(d + "T12:00:00Z");
    const w = x.getUTCDay();
    if (w !== 0 && w !== 6) out.push({ symbol: "QQFILL", date: d, hour: "", quarter: 3, year: 2026, epsEstimate: null, epsActual: null, revenueEstimate: 1e5, revenueActual: null });
    x.setUTCDate(x.getUTCDate() + 1);
    d = x.toISOString().slice(0, 10);
  }
  return out;
}
