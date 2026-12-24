// 0221: which EDGAR filer (CIK) holds a universe symbol's results 8-Ks. SEC's `company_tickers.json` is the default, but it
// silently re-points a ticker after a holding-company reorganisation (SYY → "Sysco Holdings Corp", CIK 2134688, which has
// filed no results yet; the 8-Ks are still under SYSCO CORP, 96021) and silently drops others (TECH, though BIO-TECHNE,
// 842023, still lists "TECH" in its submissions). Used by `scripts/settle-habits.ts` (EDGAR is read offline, never at
// runtime) and the coverage test (tests/unit/secCik0221.test.ts).
import { HABIT_LOOKBACK_DAYS } from "./edgarHabits";

/** 0206: companies that moved under a new holding company file under a new CIK; their earlier results sit under the old
 *  one (EDGAR's submissions file names no predecessor, so this is a curated list). Both are read. */
export const PREDECESSOR_CIK: Record<string, number[]> = { XOM: [34088], SYY: [96021] };

/** 0221: tickers SEC's map no longer lists, mapped by hand. The script checks each against the CIK's `submissions.tickers`
 *  and says so when it doesn't match. */
export const CIK_OVERRIDE: Record<string, number> = { TECH: 842023 };

/** The CIKs to read for `sym`, newest filer first: [] when SEC's map and the overrides both miss it. A hand override wins
 *  over SEC's map (review: if SEC later hands a dropped ticker to another company, the override still names ours; the
 *  script's ticker check says when the override itself goes stale). */
export function secCiks(sym: string, cikOf: Map<string, number>): number[] {
  const cik = CIK_OVERRIDE[sym] ?? cikOf.get(sym) ?? cikOf.get(sym.replace(".", "-"));
  return cik ? [cik, ...(PREDECESSOR_CIK[sym] ?? []).filter((c) => c !== cik)] : [];
}

/** Why a universe symbol has no `data/report-dates.json` days, as `settle:habits` found it:
 *  - `foreign`: files 6-K / 20-F / 40-F (results never come as an 8-K);
 *  - `no-cik`: neither SEC's map nor CIK_OVERRIDE knows the ticker (deregistered, renamed, or dropped from the map);
 *  - `no-results-8k`: a domestic filer with no item 2.02 8-K in the lookback, either a company that reports in its 10-Q
 *    and a press release only, or a CIK that moved (check for a predecessor). */
export type SkipKind = "foreign" | "no-cik" | "no-results-8k";

const FOREIGN_FORMS = new Set(["6-K", "20-F", "40-F", "6-K/A", "20-F/A", "40-F/A"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function skipKind(subs: any[], today: string): Exclude<SkipKind, "no-cik"> {
  const t = Date.parse(`${today}T00:00:00Z`);
  for (const s of subs) {
    const r = s?.filings?.recent;
    if (!r || !Array.isArray(r.form)) continue;
    for (let i = 0; i < r.form.length; i++) {
      const d = Date.parse(`${r.filingDate?.[i]}T00:00:00Z`);
      if (FOREIGN_FORMS.has(r.form[i]) && t - d <= HABIT_LOOKBACK_DAYS * 86_400_000) return "foreign";
    }
  }
  return "no-results-8k";
}

/** Symbols known to have no results 8-Ks, each with the reason. A `no-cik` or `no-results-8k` symbol in
 *  `data/report-dates-skipped.json` that isn't here fails CI: it's a SYY/TECH-shaped gap until someone reads its filings. */
export const NO_RESULTS_8K: Record<string, string> = {
  ECHO: "EchoStar reports in its 10-Q and a press release, with no item 2.02 8-K",
  OKLO: "Oklo reports in its 10-Q and a press release, with no item 2.02 8-K",
  UUUU: "Energy Fuels reports in its 10-Q and a press release, with no item 2.02 8-K",
  AES: "deregistered (Form 15, Dec 14 2026; taken private)",
  ROKU: "deregistered (Form 15, Nov 16 2026)",
  CFLT: "deregistered (Form 15, Mar 27 2026; acquired)",
  LAZR: "deregistered (Form 15, Apr 7 2026)",
  ZI: "renamed: ZoomInfo trades as GTM (CIK 1794515); the universe refresh renames it",
  BITF: "Bitfarms is a Canadian filer with no ticker in SEC's map",
};
