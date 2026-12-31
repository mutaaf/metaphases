// Company-announced report dates (ticket 0013). Finnhub's free calendar often carries a projected date;
// when a company has published a different one, `data/date-overrides.json` records it with the press
// release as its source, and the company's date wins on the calendar, the sheet and share meta.
// Curated by hand from company releases only. Every entry needs an https `source` and a `checked` date.
import type { EarningsEvent, Session } from "./types";
import { HOLIDAYS } from "./market";

export interface DateOverride {
  date: string; // YYYY-MM-DD, the company's announced release date
  hour?: Exclude<Session, "">; // the company's announced session; left out when the company names none (0056): the row is then "session unknown", never the feed's guess for its projected day
  quarter: number; // Finnhub's quarter label for this report (used to find and replace its row)
  year: number;
  source: string; // https URL of the company's announcement (or a wire copy of it)
  checked: string; // YYYY-MM-DD the source was last read
  /** 0091: the conference-call time as the notice gives it ("3:30 p.m. CT"). Shown under the date. 0108: a call outside
   * market hours also settles the session when `hour` is left out (`callSession`). */
  call?: string;
  /** 0125: the company's release headlines EPS on another basis from the pair Nasdaq posts for it (ZS: non-GAAP $1.23
   * and GAAP −$0.17 in the 8-K, Nasdaq −$0.03 against a $0.12 consensus), so that pair is never a Beat or a Miss. Set
   * from the release only. The calendar row carries `ob` on every range, even one that can't see the feed's own row. */
  basis?: "differs";
  note?: string;
}
export type DateOverrides = Record<string, DateOverride>;

/** Days after its date that an override keeps correcting Finnhub (a stale projected row can linger past the print). */
export const EXPIRE_DAYS = 14;
/** Rows of the same symbol this close to the override date are the same report, whatever quarter label they carry. */
export const SAME_REPORT_DAYS = 21;
/** A future override whose source hasn't been re-read in this long fails the gate. */
export const MAX_CHECK_AGE = 30;

const dayNum = (d: string) => Date.parse(d + "T12:00:00Z") / 86400000;
const gap = (a: string, b: string) => Math.abs(dayNum(a) - dayNum(b));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** 0091: a call time as a notice gives it: "4:30 p.m. ET", "9 a.m. CT". */
export const CALL = /^(1[0-2]|[1-9])(:[0-5]\d)? (a\.m\.|p\.m\.) (ET|CT|MT|PT)$/;

const ZONE_TO_ET: Record<string, number> = { ET: 0, CT: 1, MT: 2, PT: 3 };

/**
 * 0108: the session a company's call time settles. Results come out before the call, so a call before 9:30 a.m. ET
 * means before the open, and one at 4:00 p.m. ET or later means after the close. A call during market hours says
 * nothing about when the results came out: undefined, never a guessed `dmh`.
 */
export function callSession(call: string | undefined): "bmo" | "amc" | undefined {
  const m = call ? CALL.exec(call) : null;
  if (!m) return undefined;
  const h12 = Number(m[1]) % 12;
  const min = (h12 + (m[3] === "p.m." ? 12 : 0) + ZONE_TO_ET[m[4]]) * 60 + (m[2] ? Number(m[2].slice(1)) : 0);
  if (min < 9 * 60 + 30) return "bmo";
  if (min >= 16 * 60) return "amc";
  return undefined;
}

/** 0108: a company date's session: its stated session, else the one its call time settles, else blank. */
export const overrideSession = (o: DateOverride): Session => o.hour ?? callSession(o.call) ?? "";

export function activeOverrides(all: DateOverrides, today: string): DateOverrides {
  // 0246: a sheet asks about ten times per build; the answer only changes with the day. Frozen: callers only read it.
  const memo = ACTIVE.get(all);
  if (memo?.today === today) return memo.out;
  const out: DateOverrides = {};
  const t = dayNum(today);
  for (const [s, o] of Object.entries(all)) if (t - dayNum(o.date) <= EXPIRE_DAYS) out[s] = o;
  Object.freeze(out);
  ACTIVE.set(all, { today, out });
  return out;
}
const ACTIVE = new WeakMap<DateOverrides, { today: string; out: DateOverrides }>();

const sameReport = (o: DateOverride, d: string, q: number | undefined, y: number | undefined) =>
  (q === o.quarter && y === o.year) || gap(d, o.date) <= SAME_REPORT_DAYS;

/** A row dated more than this many days before the company's date can't hold that report's results (0081). */
export const FIGURES_EARLY_DAYS = 7;
/**
 * Whether a feed row's actual figures can belong to the company's report: only once the company's date has come,
 * and only from a row on or after that date, or a few days before it (a feed projecting a day early). Figures on a
 * row weeks earlier were misfiled by the feed (PATH's phantom Nov 12 "miss" for a Dec 3 report, 0080/0081), and
 * moving them to the company's date would show a report that never happened.
 */
const figuresFit = (d: string, o: DateOverride, today: string) =>
  o.date <= today && (d >= o.date || gap(d, o.date) <= FIGURES_EARLY_DAYS);
/** 0123: how far before the company's date a same-quarter actual still means the report came early (CRWD: 8 days). */
export const REPORTED_EARLY_DAYS = 14;
/**
 * 0123: a report that has happened outranks an announced date. A company can pull its report forward (CrowdStrike
 * reported Q3 FY27 on Nov 23 with its Zscaler deal; its notice had said Dec 1), and then the feed's row for that
 * quarter carries the actual on the real day. Moving it to the old date would blank the figures and show a report
 * that won't happen. True when a row with the override's exact quarter label has an actual, is dated before the
 * company's date, has passed, and is more than FIGURES_EARLY_DAYS but at most REPORTED_EARLY_DAYS before it. Within a
 * week the feed's day is just off and the company's date wins as before (0081's FIS-style rule); figures weeks
 * earlier stay a misfiled phantom (PATH, 0080/0081).
 */
export function reportedEarly(rows: { date: string; quarter?: number; year?: number; actual: number | null | undefined }[], o: DateOverride, today: string): boolean {
  return rows.some((r) => r.actual != null && r.quarter === o.quarter && r.year === o.year && r.date < o.date && r.date <= today
    && gap(r.date, o.date) > FIGURES_EARLY_DAYS && gap(r.date, o.date) <= REPORTED_EARLY_DAYS);
}
/** 0123: rows of a report that came early: the reported row(s) stay where they are, its other rows (projections) go. */
const keepReported = <T>(mine: T[], actual: (r: T) => number | null | undefined) => mine.filter((r) => actual(r) != null);

/** Which of several rows for the same report to keep: the one on the company's date, then one with results that fit, then estimates. */
const rank = (e: EarningsEvent, o: DateOverride, today: string) =>
  (e.d === o.date ? 4 : 0) + (e.eA != null && figuresFit(e.d, o, today) ? 2 : 0) + (e.eE != null ? 1 : 0);

/**
 * Calendar events for [from, to]: an overridden symbol's row for that report is moved to the company's date
 * and session (estimates kept), or added without estimates when Finnhub has no row, or dropped when the
 * company's date falls outside the range.
 */
export function applyToEvents(events: EarningsEvent[], all: DateOverrides, from: string, to: string, today: string, tracked: (s: string) => boolean = () => true): EarningsEvent[] {
  const live = activeOverrides(all, today);
  if (!Object.keys(live).length) return events;
  const out: EarningsEvent[] = [];
  const found = new Map<string, EarningsEvent>();
  // 0085: the best-ranked row of the report that has an estimate, for a chosen row with none (a twin carries it).
  const est = new Map<string, EarningsEvent>();
  for (const e of events) {
    const o = live[e.s];
    if (o && sameReport(o, e.d, e.q, e.y)) {
      const prev = found.get(e.s);
      if (!prev || rank(e, o, today) > rank(prev, o, today)) found.set(e.s, e);
      const pe = est.get(e.s);
      if ((e.eE != null || e.rE != null) && (!pe || rank(e, o, today) > rank(pe, o, today))) est.set(e.s, e);
      continue;
    }
    out.push(e);
  }
  // 0123: a symbol whose report came early: its override is inert, the reported row stays with its figures.
  const early = new Set(Object.entries(live).filter(([s, o]) => reportedEarly(events.filter((e) => e.s === s && sameReport(o, e.d, e.q, e.y)).map((e) => ({ date: e.d, quarter: e.q, year: e.y, actual: e.eA })), o, today)).map(([s]) => s));
  if (early.size) out.push(...keepReported(events.filter((e) => early.has(e.s) && sameReport(live[e.s], e.d, e.q, e.y)), (e) => e.eA));
  for (const [s, o] of Object.entries(live)) {
    if (early.has(s)) continue;
    if (o.date < from || o.date > to) continue;
    const wd = new Date(o.date + "T12:00:00Z").getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const chosen = found.get(s);
    const twin = est.get(s);
    const base = chosen && twin && chosen.eE == null && chosen.rE == null ? { ...chosen, ...pickEstimates(twin) } : chosen;
    out.push(base
      ? { ...base, d: o.date, h: overrideSession(o), o: o.source, ...(base.d !== o.date ? { sd: base.d } : {}), ...(figuresFit(base.d, o, today) ? {} : { eA: null, rA: null }), ...(o.basis === "differs" ? { ob: 1 as const } : {}) }
      : { s, d: o.date, h: overrideSession(o), q: o.quarter, y: o.year, eE: null, eA: null, rE: null, rA: null, t: tracked(s) ? 1 : 0, o: o.source, ...(o.basis === "differs" ? { ob: 1 as const } : {}) });
  }
  return out;
}

/**
 * 0085: an override row built without the feed's row (that row sat on a day outside the requested range) gets the
 * estimates from the same override applied to the neighbouring days' rows (`moved`: in-range rows from a cache-only
 * pad read). Only a row with neither estimate is filled, only from an override row on the same symbol and day, and
 * only with estimates and their marks: never figures. Nothing found leaves it null ("—").
 */
/** A row's estimates and the marks that say what they are (0049 `nE`, the pre-report snapshot `pr`); never figures. */
const pickEstimates = (m: EarningsEvent): Partial<EarningsEvent> => ({
  eE: m.eE, rE: m.rE, ...(m.pr ? { pr: m.pr } : {}), ...(m.nE != null ? { nE: m.nE } : {}),
});

export function carryEstimates(rows: EarningsEvent[], moved: EarningsEvent[]): EarningsEvent[] {
  const by = new Map(moved.filter((e) => e.o && (e.eE != null || e.rE != null)).map((e) => [`${e.s}|${e.d}`, e]));
  if (!by.size) return rows;
  return rows.map((e) => {
    if (!e.o || e.eE != null || e.rE != null) return e;
    const m = by.get(`${e.s}|${e.d}`);
    return m ? { ...e, ...pickEstimates(m) } : e;
  });
}

/** Finnhub `calendar/earnings?symbol=` rows for one symbol, with the company's date applied the same way. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyToRows(symbol: string, rows: any[], all: DateOverrides, today: string): any[] {
  const o = activeOverrides(all, today)[symbol];
  if (!o) return rows;
  const mine = rows.filter((r) => sameReport(o, r.date, r.quarter, r.year));
  const rest = rows.filter((r) => !mine.includes(r));
  if (reportedEarly(mine.map((r) => ({ date: r.date, quarter: r.quarter, year: r.year, actual: r.epsActual })), o, today)) return [...rest, ...keepReported(mine, (r) => r.epsActual)];
  const base = mine.find((r) => r.date === o.date) ?? mine.find((r) => r.epsActual != null && figuresFit(r.date, o, today)) ?? mine.find((r) => r.epsEstimate != null) ?? mine[0];
  const fixed = base
    // 0119 bounce 1: `feedDate` keeps the feed's day, where the calendar took the pre-report snapshot (`preReportDay` runs
    // per feed day, before the override moves the row), so the sheet reads the same bar.
    ? { ...base, date: o.date, hour: overrideSession(o), source: o.source, ...(base.date !== o.date ? { feedDate: base.date } : {}), ...(figuresFit(base.date, o, today) ? {} : { epsActual: null, revenueActual: null }), ...(o.basis === "differs" ? { offBasis: true } : {}) }
    : { symbol, date: o.date, hour: overrideSession(o), quarter: o.quarter, year: o.year, epsEstimate: null, epsActual: null, revenueEstimate: null, revenueActual: null, source: o.source, ...(o.basis === "differs" ? { offBasis: true } : {}) };
  return [...rest, fixed];
}

/** Gate for the committed file: problems as "SYM: message". Expired entries are inert and not checked for age. */
export function validateOverrides(raw: unknown, today: string): string[] {
  const errs: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["file: must be an object keyed by symbol"];
  for (const [s, v] of Object.entries(raw as Record<string, any>)) {
    if (s.startsWith("_")) continue; // comments
    const bad = (m: string) => errs.push(`${s}: ${m}`);
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)) bad("symbol must be upper case");
    if (!v || typeof v !== "object") { bad("entry must be an object"); continue; }
    if (typeof v.date !== "string" || !ISO.test(v.date)) bad("date must be YYYY-MM-DD");
    else if ([0, 6].includes(new Date(v.date + "T12:00:00Z").getUTCDay())) bad("date falls on a weekend; check the release");
    if (v.hour !== undefined && !["bmo", "amc", "dmh"].includes(v.hour)) bad("hour must be bmo, amc or dmh, or left out when the company names no session");
    if (v.basis !== undefined && v.basis !== "differs") bad('basis must be "differs" (the release headlines EPS on another basis from Nasdaq\'s pair), or left out');
    if (v.call !== undefined && (typeof v.call !== "string" || !CALL.test(v.call))) bad('call must read like "3:30 p.m. CT" (the notice\'s time and zone: ET, CT, MT or PT)');
    if (!Number.isInteger(v.quarter) || v.quarter < 1 || v.quarter > 4) bad("quarter must be 1–4");
    if (!Number.isInteger(v.year)) bad("year must be a number");
    if (typeof v.source !== "string" || !/^https:\/\/[^\s]+\.[^\s]+/.test(v.source)) bad("source must be an https URL of the company's announcement");
    if (typeof v.checked !== "string" || !ISO.test(v.checked)) { bad("checked must be YYYY-MM-DD"); continue; }
    if (v.checked > today) bad(`checked ${v.checked} is in the future`);
    if (typeof v.date === "string" && ISO.test(v.date) && dayNum(today) - dayNum(v.date) <= EXPIRE_DAYS && dayNum(today) - dayNum(v.checked) > MAX_CHECK_AGE)
      bad(`checked ${v.checked} is more than ${MAX_CHECK_AGE} days old; re-read the source`);
  }
  return errs;
}

/**
 * The NYSE holiday on `d` ("Thanksgiving"), or null on a trading day (early closes trade). A feed's projected
 * report on a US market holiday is almost surely not the real date (0045). Weekends are deliberately not
 * flagged: some companies really do publish then (Berkshire releases on Saturdays).
 */
export function closedDay(d: string): string | null {
  return HOLIDAYS.find((x) => x.date === d)?.name ?? null;
}

/** Flags upcoming calendar events projected onto a market holiday (`c`), unless the company announced the date (`o`) or results are in. */
export function flagClosed(events: EarningsEvent[]): EarningsEvent[] {
  return events.map((e) => {
    const c = e.o || e.eA != null ? null : closedDay(e.d);
    return c ? { ...e, c } : e;
  });
}

/** 0128: one company-dated quarter's estimates as its sheet's `next` shows them. */
/** `at`: when the upstream reading behind it was fetched (ms), so an older reading never replaces a newer one (bounce 1).
 *  An entry with both estimates null and an `at` is a "no estimate" reading: it fills nothing and keeps an older reading
 *  from bringing the number back until it ages out. */
/** `cur`: the estimates' currency when it isn't the dollar (0135: TD, BNS in CAD), so they fill only a row in the same one. */
export interface QuarterEstimate { date: string; quarter: number; year: number; epsE: number | null; revE: number | null; at?: number; cur?: string; /** 0191 bounce 1: `epsE` is Nasdaq's day-calendar consensus (the sheet's `estFrom`), so a sheet whose Nasdaq read fails can show it again. */ src?: "nq" }
/** 0128: symbol → the estimate its latest full sheet showed for its company-dated report. */
export type SheetEstimates = Record<string, QuarterEstimate>;
/** How long after its date an entry is kept (an override keeps correcting the feed this long, EXPIRE_DAYS). */
export const SHEET_ESTIMATE_KEEP_DAYS = EXPIRE_DAYS;

interface SheetNext { date: string; quarter: number; year: number; epsE: number | null; revE: number | null; currency?: string; confirmed?: string; status?: string; overdue?: true; feedDay?: string; epsBasis?: string; estFrom?: string; estMissing?: string }

/**
 * 0128: what a freshly built sheet says about its company-dated report's estimate, for the calendar to show the same
 * number. Only a company date (`confirmed`, not Nasdaq's lead), never a REIT's off-basis estimate, never
 * "checking" or overdue. 0135: any currency, named in `cur` when it isn't the dollar (BNS's sheet said CA$2.18 while
 * its calendar row said CA$2.20, because a CAD sheet was never remembered). "results-pending" counts: its estimate is the bar going in. null = the sheet shows no such
 * estimate, so the calendar mustn't either.
 */
export function sheetEstimateOf(next: SheetNext | null | undefined): QuarterEstimate | null {
  // A due report's `next` ("results-pending") no longer carries the link; it is still that company-dated report (the
  // calendar matches its date and quarter to the override row).
  // 0243: a dated seed isn't a reading of anything live: the calendar takes it from the committed file itself (`fillFromSeeds`).
  if (!next || !(next.confirmed || next.status === "results-pending") || next.feedDay || next.epsBasis || next.overdue || next.status === "checking" || next.estFrom === "seed") return null;
  if (next.epsE == null && next.revE == null) return null;
  const cur = next.currency ?? "USD";
  if (!/^[A-Z]{3}$/.test(cur)) return null;
  return { date: next.date, quarter: next.quarter, year: next.year, epsE: next.epsE ?? null, revE: next.revE ?? null, ...(cur !== "USD" ? { cur } : {}), ...(next.estFrom === "nasdaq" && next.epsE != null ? { src: "nq" as const } : {}) };
}

/**
 * 0191 bounce 1: whether a built sheet knows its estimate. A sheet whose estimate source couldn't be reached
 * (`estMissing`) knows nothing about Nasdaq's consensus: writing its "—" over a remembered `src: "nq"` reading would wipe
 * the consensus another colo (or an earlier read) found, so that entry is left as it is.
 */
/** 0191 bounce 1: the sheet's note (beside the "—") when the only estimate source for a company-dated report couldn't be read. */
export const ESTIMATE_UNREACHED = "Couldn't reach the estimate source just now: our data feed has no estimate for this report, and Nasdaq's calendar, where we read the consensus, didn't answer. The EPS estimate shows “—” for now.";
export const sheetEstimateKnown = (next: SheetNext | null | undefined): boolean => !next?.estMissing && next?.estFrom !== "seed";

/**
 * 0128: the document with this symbol's latest answer and old entries pruned; the same object when nothing changed.
 * A sheet with no estimate for the same report day (`nextDate`) removes the entry (the sheet shows "—", so must the
 * calendar). A sheet that has moved on to the next report keeps it: that day's bar going in, until it ages out.
 */
export function withSheetEstimate(doc: SheetEstimates, symbol: string, entry: QuarterEstimate | null, today: string, nextDate?: string, readAt?: number): SheetEstimates {
  const cut = dayNum(today) - SHEET_ESTIMATE_KEEP_DAYS;
  const old = doc?.[symbol];
  // Bounce 1: a colo rebuilding from an older upstream copy never overwrites (or brings back) a newer reading.
  if (readAt != null && old?.at != null && readAt < old.at) entry = old;
  else if (!entry && old && old.date !== nextDate) entry = old;
  // A dated "no estimate" reading stays as a marker, so an older reading can't restore the number.
  else if (!entry && old && readAt != null) entry = { date: old.date, quarter: old.quarter, year: old.year, epsE: null, revE: null, at: readAt };
  else if (entry && readAt != null) entry = { ...entry, at: readAt };
  const kept = Object.entries(doc ?? {}).filter(([s, e]) => s !== symbol && e && dayNum(e.date) >= cut);
  if (entry && dayNum(entry.date) < cut) entry = null;
  // The same answer read again is no change (its newer time alone isn't worth a write).
  const strip = (e: QuarterEstimate | null | undefined) => (e ? JSON.stringify({ ...e, at: undefined }) : "null");
  const same = strip(old) === strip(entry);
  if (same && kept.length === Object.keys(doc ?? {}).length - (old ? 1 : 0)) return doc;
  if (same && old && entry) entry = old;
  return Object.fromEntries(entry ? [...kept, [symbol, entry]] : kept);
}

/** Bounce 1: the shared (KV) document and this colo's own copy, entry by entry the newer reading (KV on a tie). */
export function newestEstimates(shared: SheetEstimates | null | undefined, local: SheetEstimates | null | undefined): SheetEstimates | null {
  if (!shared) return local ?? null;
  if (!local) return shared;
  const out: SheetEstimates = { ...shared };
  for (const [s, e] of Object.entries(local)) if (e && (!out[s] || (e.at ?? 0) > (out[s].at ?? 0))) out[s] = e;
  return out;
}

/**
 * 0128: a company-dated row the feed's range calendar has no row for (PATH Dec 3: Finnhub's Q3 row is the Nov 12
 * phantom, so the override builds a bare row) takes the estimates its sheet's `next` showed for that report, so the
 * calendar, the sheet and the unfurl show one number. Only from an entry with the row's exact date and quarter label,
 * and only estimates: never figures. A different quarter (the Mar 9 projection) or no entry leaves the row as it is.
 *
 * 0135: not only a bare row. A company-dated row still waiting for its figures takes the sheet's estimate over the
 * range feed's (TD Dec 3: the range call said CA$2.60, the sheet's `symbol=` call CA$2.56), so a reader sees one
 * number on the row, the sheet and its share card. The sheet is the one source: its reading is the latest `symbol=`
 * answer for that report, and it rewrites the entry whenever its number changes. Only in the row's own currency
 * (`curOf`: the company's estimate currency, unless the row says `ec`), and a "no estimate" marker changes nothing.
 */
export function fillFromSheets(rows: EarningsEvent[], doc: SheetEstimates | null | undefined, curOf: (symbol: string) => string = () => "USD"): EarningsEvent[] {
  if (!doc) return rows;
  return rows.map((e) => {
    // A REIT's off-basis pair (`nE`) or a post-print snapshot (`pr`) is already a deliberate estimate: left alone.
    if (!open(e) || e.nE != null || e.pr) return e;
    const m = doc[e.s];
    if (!m || m.date !== e.d || m.quarter !== e.q || m.year !== e.y || (m.epsE == null && m.revE == null)) return e;
    if ((m.cur ?? "USD") !== (e.ec ?? curOf(e.s))) return e;
    // A sheet reading with no EPS never blanks a real EPS the row has (a gap in one answer isn't "no estimate").
    if (m.epsE == null && e.eE != null) return e;
    if (e.eE === m.epsE && (e.rE === m.revE || m.revE == null)) return e;
    // 0191 review: an entry with no revenue (Nasdaq's consensus gives none) never blanks a revenue estimate the row has.
    return { ...e, eE: m.epsE ?? null, rE: m.revE ?? e.rE ?? null };
  });
}

/** A company-dated row with no figures yet: its estimates are the bar going in, which the sheet also shows. */
const open = (e: EarningsEvent) => !!e.o && e.eA == null && e.rA == null;
const bare = (e: EarningsEvent) => open(e) && e.eE == null && e.rE == null;
/** 0128: whether any row is still bare (no estimate at all). */
export const hasBareOverrideRow = (rows: EarningsEvent[]): boolean => rows.some(bare);
/** 0135: whether any row is one `fillFromSheets` could fill (so the calendar reads the document only then). */
export const hasOpenOverrideRow = (rows: EarningsEvent[]): boolean => rows.some(open);

/**
 * 0191: Nasdaq's day-calendar consensus for a company-dated report that has no estimate of its own. Finnhub can skip
 * the quarter altogether (KB Home's Dec 22 Q4: its next KBH row is March's Q1), so the override row is built bare and
 * no feed estimate exists to carry over. Nasdaq's calendar for the report day (`dayEps`: symbol → `epsForecast`) still
 * lists the consensus going in. Only a company's own date (`source`), today or ahead, no figures yet, and neither
 * estimate known: never over an estimate the row has. null = nothing to fill (the sheet says "—").
 */
interface FeedRowLike { date: string; source?: unknown; epsEstimate?: number | null; revenueEstimate?: number | null; epsActual?: number | null; revenueActual?: number | null }
/** 0191: a company-dated `symbol=` row, today or ahead, with no figures and no estimate at all (the only kind Nasdaq's consensus fills). */
export const bareCompanyDated = (row: FeedRowLike | null | undefined, today: string): boolean =>
  !!row && !!row.source && typeof row.date === "string" && row.date >= today && row.epsEstimate == null && row.revenueEstimate == null && row.epsActual == null && row.revenueActual == null;
/**
 * 0191 bounce 1: Nasdaq's consensus for this report as an earlier sheet read it (the 0128 document's `src: "nq"` entry for
 * the same day and quarter), used when this request's Nasdaq read fails. Only for the same bare company-dated row the
 * live read would fill, and only a dollar figure. null = none remembered.
 */
export function rememberedNasdaqEstimate(doc: SheetEstimates | null | undefined, symbol: string, row: FeedRowLike & { quarter?: number; year?: number }, today: string): number | null {
  if (!bareCompanyDated(row, today)) return null;
  const m = doc?.[symbol];
  if (!m || m.src !== "nq" || m.cur || m.date !== row.date) return null;
  if (row.quarter != null && m.quarter !== row.quarter) return null;
  if (row.year != null && m.year !== row.year) return null;
  return typeof m.epsE === "number" && Number.isFinite(m.epsE) ? m.epsE : null;
}
export function nasdaqEstimateFor(symbol: string, row: FeedRowLike, dayEps: Record<string, number> | null | undefined, today: string): number | null {
  if (!bareCompanyDated(row, today)) return null;
  const v = dayEps?.[symbol];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
