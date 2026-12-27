// 0139: a past report's EPS settled from the company's own release. The feed's actual for a non-US filer can be a
// figure the company never published (BMO Dec 2: Finnhub CA$3.807954 against the release's adjusted C$3.74; BNS:
// CA$2.196 against adjusted $2.16), and it comes and goes by colo, so the calendar called a miss a "beat of 1%" on
// some reads and "Figures pending" on others. An entry here is the company's figure on the basis the consensus uses
// (adjusted diluted EPS for Canada's banks), read from the filing, and it replaces whatever the feed says for that
// report on the calendar, the sheet and The Read, on every colo. Entries never expire, like settled sessions.
// Curated by hand from the company's release or its 6-K / 8-K exhibit: `data/settled-figures.json`, checked by
// `validateFigures`. The feed's revenue actual is withheld on a settled report (0139 bounce 2): a bank's revenue basis is a
// separate question, and the vendor's figure isn't the release's.
import { ADS_SHARES } from "./adsBasis";
import type { EarningsEvent } from "./types";

export interface SettledFigure {
  date: string; // YYYY-MM-DD, the report day (the release's date)
  quarter: number; // the feed's quarter label for this report
  year: number;
  /** EPS as the release prints it, on `basis`. 0195: `null` when the company prints no figure for this quarter at all
   *  (Bitmine files its year in one 10-K, no quarterly release): the feed's figure is dropped and `unprinted` says why. */
  eps: number | null;
  /** 0139 bounce 2: the consensus this report is judged against, in `currency`: the feed's pre-report estimate as the
   *  calendar served it before the print. Settled with the figure, so no other pair (Nasdaq's dollars, a revised
   *  estimate) can give the report another verdict on any surface. 0173: `null` when no bar on the feed's basis is
   *  known (no snapshot, none approved): the release's figure is shown with no surprise and no verdict, and the report
   *  stays out of the beat record. Never filled with another vendor's consensus (JBL: Nasdaq's $3.89 isn't the $4.40's basis). */
  est: number | null;
  /** ISO currency of `eps` ("CAD"). */
  currency: string;
  /** Which of the release's per-share figures this is: the one the consensus is set on. */
  basis: "adjusted" | "reported";
  /** The 6-K or 8-K accession number carrying the release ("0001193125-26-484394"). */
  filing: string;
  /** https URL of the release or the filing's exhibit. */
  source: string;
  checked: string; // YYYY-MM-DD the source was read
  /** 0152 sweep: the release's own total revenue, in `currency` units (WMB "Total revenues 3,223" → 3223000000).
   *  Without it a settled report shows no revenue actual (the feed's figure is the vendor's, 0139 bounce 2). */
  rev?: number;
  /** 0162: the release's own diluted EPS when `eps` (the like-for-like figure the consensus is set on) isn't printed as
   *  such: Costco's release says $5.66 a share and names $0.73 of one-offs, so the Street's ex-items $4.93 is graded.
   *  Every surface that quotes `eps` names this beside it; nothing ever grades it. To the cent, never equal to `eps`. */
  printed?: number;
  /** 0162: with `printed`, what `eps` leaves out, in plain words for a first-time investor ("one-time tax benefits and
   *  tariff refunds"). Read as "$4.93 excluding …". */
  excludes?: string;
  /** 0195: with `eps: null`, the company's own reason in plain words, shown where the figure would be ("Bitmine reports
   *  its year in one filing (the 10-K); it doesn't print a fourth-quarter figure."). No bar, no revenue, nothing graded. */
  unprinted?: string;
  note?: string;
}
export type SettledFigures = Record<string, SettledFigure[]>;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** 0162: the release's printed EPS beside a graded figure that isn't it, for the surfaces that quote `eps`. */
export interface PrintedEps { printed: number; excludes: string }
export const printedOf = (f: SettledFigure | undefined): PrintedEps | undefined =>
  f && f.eps !== null && typeof f.printed === "number" && f.printed !== f.eps && f.excludes ? { printed: f.printed, excludes: f.excludes } : undefined;
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;

/** The settled EPS of `sym`'s report on `date`, once that day has come. */
export function settledEps(all: SettledFigures, sym: string, date: string | undefined, today: string): SettledFigure | undefined {
  if (!date || date > today) return undefined;
  return all[sym]?.find((f) => f.date === date);
}

/**
 * Calendar rows: a row on a settled report day carries the company's EPS and the settled consensus, in the figure's
 * currency, whatever pair the row held before. 0139 bounce 2: that includes Nasdaq's dollar pair (`pr: "n"`,
 * `ec: "USD"`, CIBC US$1.73 → 1.84, a "beat" the company's C$2.58 against C$2.5943 isn't), on every range shape. The
 * marks that said its EPS was something else go with it: Nasdaq's pair or figure on another basis (`pr`, `nA`, `nE`,
 * `ob`), figures that didn't load (`fu`), and a phantom-report verdict (`od`, `pf`, `nx`): the filing says the report
 * happened. Revenue the release doesn't print isn't shown (`rA` null): the feed's figure is the vendor's, like its EPS.
 */
export function applySettledFigures(events: EarningsEvent[], all: SettledFigures, today: string, curOf: (s: string) => string = () => "USD"): EarningsEvent[] {
  return events.map((e) => {
    const f = settledEps(all, e.s, e.d, today);
    if (!f) return unvouchedFeedFigures(e.s, e.ec ?? curOf(e.s), e, today) ? { ...e, eA: null, rA: null } : e;
    return settledRow(e, f, curOf(e.s));
  });
}

/** One settled report as a calendar row: the release's EPS against the settled consensus, in the release's currency. */
export function settledRow<T extends Partial<EarningsEvent>>(e: T, f: SettledFigure, home: string): T {
  const { nA: _nA, nE: _nE, ob: _ob, fu: _fu, od: _od, pf: _pf, nx: _nx, pr: _pr, ec: ec, ...rest } = e;
  // A revenue estimate in the pair's other currency (none today: Nasdaq's dollar pair drops it) never stays beside it.
  const sameCur = (ec ?? home) === f.currency;
  const { pA: _pA, ...base } = rest as typeof rest & { pA?: number };
  // 0162: the release's printed figure travels with the graded one (the day drawer names it under the actual).
  const p = printedOf(f);
  return { ...base, eA: f.eps, eE: f.est, rA: f.rev ?? null, ...(p ? { pA: p.printed } : {}), ...(f.eps === null ? { np: 1, rE: null } : {}), ...(sameCur ? {} : { rE: null }), ...(f.currency !== home ? { ec: f.currency } : {}) } as T;
}

/**
 * 0139 (reopened): the feed's own figures for a report in a currency other than dollars, with no entry in this file.
 * Every Canadian bank's feed EPS on Dec 2–3 was a six-decimal figure 4–8 cents off the release's (CM CA$2.624576 vs
 * adjusted C$2.58, a "beat" that was a miss), so such a figure is never shown or graded: the row says "Figures pending"
 * on the calendar and the sheet, the same on every surface, until the release is settled here. Revenue goes with it,
 * so a report is never half-shown. A pair from Nasdaq (`pr: "n"`) is a second source and stays; a report in dollars
 * (or an ADR row whose pair is in dollars, `ec: "USD"`) is untouched, and so are the eight per-ADS ADRs
 * (`ADS_SHARES`), whose feed figures are already checked against Nasdaq's report history (0100, 0103).
 */
export function unvouchedFeedFigures(sym: string, cur: string | undefined, row: { d?: string; date?: string; eA?: number | null; rA?: number | null; pr?: string }, today: string): boolean {
  const d = row.d ?? row.date;
  return cur !== "USD" && !(sym in ADS_SHARES) && !!d && d <= today && row.pr !== "n" && (row.eA != null || row.rA != null);
}

/** Gate for the committed file: problems as "SYM date: message". */
export function validateFigures(raw: unknown, today: string): string[] {
  const errs: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["file: must be an object keyed by symbol"];
  for (const [s, list] of Object.entries(raw as Record<string, any>)) {
    if (s.startsWith("_")) continue;
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)) errs.push(`${s}: symbol must be upper case`);
    if (!Array.isArray(list)) { errs.push(`${s}: must be a list of reports`); continue; }
    // A per-ADS ADR's rows are dollars per ADS; a per-share home-currency figure would land on them unscaled (0103).
    if (s in ADS_SHARES) errs.push(`${s}: a per-ADS ADR is checked against Nasdaq (0100, 0103), not settled here`);
    const seen = new Set<string>();
    for (const v of list) {
      const bad = (m: string) => errs.push(`${s} ${v?.date ?? "?"}: ${m}`);
      if (!v || typeof v !== "object") { bad("entry must be an object"); continue; }
      if (typeof v.date !== "string" || !ISO.test(v.date)) { bad("date must be YYYY-MM-DD"); continue; }
      if (seen.has(v.date)) bad("listed twice");
      seen.add(v.date);
      if (v.date > today) bad("a report that hasn't happened has no figures");
      if (!Number.isInteger(v.quarter) || v.quarter < 1 || v.quarter > 4) bad("quarter must be 1–4");
      if (!Number.isInteger(v.year)) bad("year must be a number");
      if (v.est === null) { if (typeof v.note !== "string" || !/\bno\b[^.]*\bbar\b/i.test(v.note)) bad("est null (no feed-basis bar) needs a note saying why there's no bar"); }
      else if (typeof v.est !== "number" || !Number.isFinite(v.est)) bad("est must be the pre-report consensus, a number in the same currency");
      // A slipped digit (25.943 for 2.5943) would make every surface call a huge miss: the consensus sits near the print.
      else if (typeof v.eps === "number" && (Math.sign(v.est) !== Math.sign(v.eps) || Math.abs(v.est - v.eps) > 0.5 * Math.max(Math.abs(v.est), Math.abs(v.eps)))) bad("est is too far from eps to be this report's consensus");
      // 0195: a quarter the company prints no figure for: nothing shown, nothing graded, and the company's reason.
      if (v.eps === null) {
        if (typeof v.unprinted !== "string" || !v.unprinted.trim() || v.unprinted.length > 140) bad("eps null needs unprinted: the company's reason in a sentence");
        if (v.est !== null) bad("a report with no figure has no bar: est must be null");
        if (v.rev !== undefined) bad("a report with no figure has no revenue: leave rev out");
        if (v.printed !== undefined || v.excludes !== undefined) bad("a report with no figure has no printed figure");
      } else if (v.unprinted !== undefined) bad("unprinted is only for a report with no figure (eps null)");
      if (v.eps === null) { /* no figure: checked above */ }
      else if (typeof v.eps !== "number" || !Number.isFinite(v.eps)) bad("eps must be a number");
      // A release prints cents: more decimals means a converted or vendor figure, the very thing this file replaces.
      else if (Math.abs(Math.round(v.eps * 100) - v.eps * 100) > 1e-6) bad("eps must be the release's figure, to the cent");
      if (typeof v.currency !== "string" || !/^[A-Z]{3}$/.test(v.currency)) bad("currency must be an ISO code (CAD)");
      if (!["adjusted", "reported"].includes(v.basis)) bad("basis must be adjusted or reported");
      if (typeof v.filing !== "string" || !ACCESSION.test(v.filing)) bad("filing must be the 6-K or 8-K accession number (0001193125-26-484394)");
      if (typeof v.source !== "string" || !/^https:\/\/[^\s]+\.[^\s]+/.test(v.source)) bad("source must be an https URL of the release or filing");
      if (v.rev !== undefined && (typeof v.rev !== "number" || !Number.isFinite(v.rev) || v.rev <= 0 || v.rev < 1e5)) bad("rev must be the release's total revenue in currency units (3223000000, not 3,223 millions)");
      // 0162: a printed figure beside the graded one has to be checkable in the filing, and say what the graded one excludes.
      if (v.printed !== undefined || v.excludes !== undefined) {
        if (typeof v.printed !== "number" || !Number.isFinite(v.printed)) bad("printed must be the release's diluted EPS, a number");
        else if (Math.abs(Math.round(v.printed * 100) - v.printed * 100) > 1e-6) bad("printed must be the release's figure, to the cent");
        else if (v.printed === v.eps) bad("printed is the graded eps: leave it out");
        if (typeof v.excludes !== "string" || !v.excludes.trim() || v.excludes.length > 70) bad("excludes must say in a few plain words what eps leaves out");
        if (typeof v.source !== "string" || !/^https:\/\/www\.sec\.gov\//.test(v.source)) bad("a printed figure's source must be the filing on sec.gov");
      }
      if (typeof v.checked !== "string" || !ISO.test(v.checked)) bad("checked must be YYYY-MM-DD");
      else if (v.checked < v.date) bad("checked before the report came out");
      else if (v.checked > today) bad(`checked ${v.checked} is in the future`);
    }
  }
  return errs;
}

/**
 * 0152 review: the sheet's own feed rows (`symbol=`, `stock/earnings`) for a dollar report the release settled carry
 * the settled pair, so the paths that read them before Nasdaq lists the report (or with Nasdaq down) never quote the
 * feed's figure (EIX's $0.14). Matched by report day (±1, the feed's day can be one off) or by the feed's quarter.
 */
export function settledDollarPair(all: SettledFigures, sym: string, today: string, at: { date?: string; quarter?: number; year?: number; period?: unknown }): SettledFigure | undefined {
  // 0230 review: a feed that labels a year off the company (KB Home's "Q1 2025" for Feb 2026) reuses an entry's label for
  // next year's quarter, so a label match also needs the feed row's quarter-end within PERIOD_NEAR_DAYS of the report day.
  const p = typeof at.period === "string" && /^\d{4}-\d{2}-\d{2}/.test(at.period) ? Date.parse(at.period.slice(0, 10)) : null;
  return all[sym]?.find((f) => f.currency === "USD" && f.date <= today && (at.date
    ? Math.abs(Date.parse(f.date) - Date.parse(at.date)) <= 86400000
    : f.quarter === at.quarter && f.year === at.year && (p === null || Math.abs(Date.parse(f.date) - p) <= PERIOD_NEAR_DAYS * 86400000)));
}
/** 0230 review: a report comes within about a quarter of its quarter-end (an offset year's `period` may sit a quarter late);
 *  a row labelled like an entry but ending more than this far from its report day is another year's quarter. */
export const PERIOD_NEAR_DAYS = 200;
