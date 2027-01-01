// Whether a reported revenue can be judged against its consensus estimate.
//
// Finnhub's revenue actual and estimate aren't always on the same basis: Alphabet's Q3 2026 actual
// ($111.2B) is net of traffic-acquisition costs while the estimate ($132.0B) is gross, which made an
// in-line quarter look like a 15.8% "miss". Foreign filers report in their home currency. A revenue
// surprise beyond REV_BASIS_MAX is far more often a basis mismatch than a real result, so we don't
// colour it, don't count it in any beat rate, and say so.
import { isUsd, type Currency } from "./currency";
import type { EarningsEvent } from "./types";
import { SHARE_CLASS } from "./shareClass";

/** Largest |actual / estimate − 1| we treat as the same basis. Tuned on Oct 26–30 2026: 4 of 182 rows exceed it (HIG −27.6%, VLO +17.5%, BE +13.1%, SPCX +12.3%). */
export const REV_BASIS_MAX = 0.12;

/** "revised": a hair below an estimate that may have been revised after the print (0035), so not called a miss. */
export type RevVerdict = "beat" | "miss" | "not-comparable" | "revised" | null;

/** null = nothing to judge yet (no actual or no estimate). */
export function revenueVerdict(e: Pick<EarningsEvent, "rA" | "rE"> & { pr?: EarningsEvent["pr"]; ac?: string }, cur?: Currency | null): RevVerdict {
  const { rA, rE } = e;
  if (rA == null || rE == null || !Number.isFinite(rA) || !Number.isFinite(rE)) return null;
  if (e.ac !== undefined) return "not-comparable"; // 0140
  if (!isUsd(cur) || rE <= 0 || rA <= 0 || Math.abs(rA / rE - 1) > REV_BASIS_MAX) return "not-comparable";
  if (rA < rE && e.pr !== "s" && rA / rE - 1 > -REV_REVISED_BAND) return "revised";
  return rA >= rE ? "beat" : "miss";
}

/** Revenue that isn't judged: a different basis, or an estimate that may have moved after the print. */
export const revenueSkipped = (v: RevVerdict) => v === "not-comparable" || v === "revised";

export const revenueComparable = (e: Pick<EarningsEvent, "rA" | "rE"> & { pr?: EarningsEvent["pr"] }, cur?: Currency | null) => {
  const v = revenueVerdict(e, cur);
  return v === "beat" || v === "miss";
};

/** Revenue beat rate over reported events, plus how many were left out as not comparable. */
/** `excluded` counts both kinds of unjudged revenue; `revised` is the post-print-estimate share of it (0035). */
export function revenueBeatRate(events: (Pick<EarningsEvent, "s" | "rA" | "rE"> & { pr?: EarningsEvent["pr"] })[], curOf: (s: string) => Currency | null | undefined = () => "USD") {
  let beats = 0, judged = 0, excluded = 0, revised = 0;
  for (const e of events) {
    const v = revenueVerdict(e, curOf(e.s));
    if (revenueSkipped(v)) { excluded++; if (v === "revised") revised++; }
    else if (v) { judged++; if (v === "beat") beats++; }
  }
  return { beats, judged, excluded, revised, pct: judged ? (beats / judged) * 100 : null };
}

// ── One consensus per quarter ───────────────────────────────────────────
// The calendar shows Finnhub's estimate. The sheet's reaction history is built from Nasdaq's table, whose
// `consensusForecast` can differ (META Q3 2026: Finnhub $5.79, Nasdaq $6.52 for the same $7.40 print),
// so the same quarter showed a +28% beat in one place and +13.5% in the other. Prefer Finnhub's figure
// for the quarter when we have it; Nasdaq fills the gaps. 0035 refines that for reported quarters: Finnhub
// revises toward the print, so its figure only wins when it's our pre-report snapshot.

const MON: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
/** Nasdaq "Sep 2026" or Finnhub "2026-09-30" → "2026-09". */
export function periodKey(p: unknown): string | null {
  if (typeof p !== "string") return null;
  const iso = /^(\d{4})-(\d{2})/.exec(p);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const nq = /^([A-Z][a-z]{2})\w* (\d{4})$/.exec(p.trim());
  return nq && MON[nq[1]] ? `${nq[2]}-${MON[nq[1]]}` : null;
}

/**
 * 0096: Finnhub's `stock/earnings` quarter for each Nasdaq `earnings-surprise` row. Nasdaq names the fiscal month
 * ("Jul 2026" for CrowdStrike's quarter to Jul 31); Finnhub labels an offset fiscal quarter with the calendar
 * quarter-end that contains it, often after the report date ("2026-09-30" for that quarter: LESSONS 2026-11-21).
 * An exact label still matches as before. Otherwise a row takes the Finnhub quarter only when two things agree:
 * the label is the calendar quarter-end containing Nasdaq's month, and Finnhub's own fiscal `year`/`quarter` is the
 * one the row should be, counted back from `anchor` (a Finnhub calendar row for the same company, which numbers
 * quarters the same way) by the time between the two report dates. A convention we've guessed wrong never pairs a
 * report with its neighbour's figures (#164): the row keeps Nasdaq's pair and the basis check below it decides.
 */
export function matchQuarters<T extends { period?: unknown; year?: unknown; quarter?: unknown }>(
  nq: { key: string | null; reported: string }[],
  fh: T[] | null | undefined,
  anchor?: { date: string; year?: unknown; quarter?: unknown } | null,
): (T | undefined)[] {
  const list = (Array.isArray(fh) ? fh : []).filter((f) => typeof f?.period === "string" && periodKey(f.period) != null);
  const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const int = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
  const seqOf = (y: unknown, q: unknown) => int(y) && int(q) && q >= 1 && q <= 4 ? y * 4 + (q - 1) : null;
  const anchorSeq = anchor && isDay(anchor.date) ? seqOf(anchor.year, anchor.quarter) : null;
  const quarterEnd = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return `${y}-${String(Math.ceil(m / 3) * 3).padStart(2, "0")}`;
  };
  const out = nq.map((r): T | undefined => {
    if (r.key == null) return undefined;
    const exact = list.find((f) => periodKey(f.period) === r.key);
    if (exact) return exact;
    if (anchorSeq == null || !isDay(r.reported)) return undefined;
    const qe = quarterEnd(r.key);
    if (qe === r.key) return undefined; // a calendar-quarter month that didn't match exactly: no other label is its own
    const back = Math.round((Date.parse(anchor!.date) - Date.parse(r.reported)) / 86400000 / 91.3);
    const want = anchorSeq - back;
    return list.find((f) => periodKey(f.period) === qe && seqOf(f.year, f.quarter) === want);
  });
  // One Finnhub quarter per row: two rows claiming the same one means the count is off, so neither takes it.
  return out.map((f) => f && out.filter((g) => g === f).length > 1 ? undefined : f);
}

/**
 * 0096: two feeds' actuals for one quarter on the same basis: equal, within EPS_BASIS_MAX, or a few cents apart near
 * zero (0.02 against 0.03 is rounding, not GAAP against adjusted). CRWD's Nasdaq 0.01 against Finnhub's 0.31 isn't.
 */
export const sameActual = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && Number.isFinite(a) && Number.isFinite(b) && (a === b || sameEpsBasis(a, b) || Math.abs(a - b) < EPS_NEAR_ZERO / 2);

/**
 * 0147: two feeds' actuals for one quarter that are two figures, though inside sameActual's 20% band: more than two
 * cents **and** more than 5% apart (CHWY's Nasdaq $0.16 against Finnhub's $0.20, the company's GAAP $0.20). A cent or
 * two of rounding, or a few cents on a large figure, is still one figure.
 */
export const EPS_SPLIT_CENTS = 0.02;
export const EPS_SPLIT_RATIO = 0.05;
export const feedActualsSplit = (a: number | null | undefined, b: number | null | undefined) =>
  typeof a === "number" && typeof b === "number" && Number.isFinite(a) && Number.isFinite(b)
  && Math.abs(a - b) > EPS_SPLIT_CENTS + 1e-9 && Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)) > EPS_SPLIT_RATIO;

/**
 * 0125: the feed's estimate for a report and Nasdaq's consensus aren't one measure (Finnhub's adjusted $1.1944 against
 * Nasdaq's GAAP-style $0.12 for ZS; $0.3176 against $0.00 for CRWD), so Nasdaq's pair replacing the feed's estimate
 * isn't judged against the bar the Street set. Same basis: a cent apart near zero (KSS −$0.0017 vs −$0.01, 0120), or
 * inside EPS_BAND, since the two feeds' consensus on one basis differ by 5–25% for many names (0058's LITE $4.57 vs
 * $3.82). Off basis takes more than 2× or a sign change. No feed estimate: no evidence.
 */
export const feedEstOffBasis = (feedE: number | null | undefined, nqE: number | null | undefined) =>
  fin(feedE) && fin(nqE) && !sameActual(feedE, nqE) && !epsInBand(nqE, feedE);

/** 0096: how many times every past actual the next (adjusted) estimate may be before the history reads as another basis. */
export const EPS_OFF_BASIS_RATIO = 3;
/** 0096: the 3× test needs a next estimate at least this big (a few cents against a cent or two is noise, not a basis). */
const EPS_OFF_BASIS_MIN_NEXT = 0.2; // EPS_NEAR_ZERO × 2 (declared further down)
/**
 * 0096: Nasdaq's past actuals are another measure from the next estimate (Finnhub's, the adjusted figure analysts
 * forecast). Evidence first: Finnhub's own actual for a quarter Nasdaq also lists. One that's on another basis settles
 * it (CRWD $0.31 against Nasdaq's $0.01); agreeing ones rule it out. With no Finnhub quarter, a rough test: a positive
 * estimate against nothing but losses (ASAN, SNOW), or with three or more quarters, an estimate of 20¢ or more that's
 * over EPS_OFF_BASIS_RATIO× every past actual (ZS $1.19 against $0.14). A year of history, seasonal quarters
 * included, sits inside 3×. A miss is never the result: those rows read "basis differs".
 */
export function nasdaqHistoryOffBasis(actuals: number[], nextE: number | null | undefined, pairs: { nq: number | null; fh: number | null }[] = []): boolean {
  const both = pairs.filter((p) => fin(p.nq) && fin(p.fh));
  if (both.some((p) => !sameActual(p.nq, p.fh))) return true;
  if (both.length) return false;
  const a = actuals.filter(fin);
  if (!fin(nextE) || nextE < EPS_NEAR_ZERO / 2 || a.length < 2) return false;
  if (a.every((x) => x < 0)) return true;
  return a.length >= 3 && nextE >= EPS_OFF_BASIS_MIN_NEXT && nextE > EPS_OFF_BASIS_RATIO * Math.max(...a.map(Math.abs));
}

export interface ConsensusPick { epsE: number | null; epsA: number | null; surprisePct: number | null; source: "finnhub" | "nasdaq" | null }
const num = (v: unknown) => { const x = typeof v === "number" ? v : parseFloat(String(v ?? "")); return Number.isFinite(x) ? x : null; };

/**
 * The estimate, actual and surprise for one past quarter. `fh` is Finnhub's figure for the same quarter
 * (the calendar row on the same report date, or stock/earnings on the same fiscal period), or undefined.
 * `snapshot` is Finnhub's estimate as recorded before the print (0035). For a reported quarter, the
 * order is: snapshot, then Nasdaq's consensus when it's on Finnhub's basis, then Finnhub's current figure.
 */
export function pickConsensus(nq: { estimate: unknown; actual: unknown; surprisePct: unknown }, fh?: { estimate: unknown; actual: unknown } | null, snapshot?: number | null): ConsensusPick {
  const fA = num(fh?.actual), nE = num(nq.estimate), nA = num(nq.actual);
  let fE = num(fh?.estimate);
  const reported = fA != null || nA != null;
  if (reported && fE != null) {
    const snap = num(snapshot);
    if (snap != null) fE = snap;
    else if (sameEpsBasis(nE, fE)) fE = null; // Finnhub's figure may have moved after the print: use Nasdaq's
  }
  const useFh = fE != null;
  const epsE = useFh ? fE : nE;
  const epsA = useFh ? fA ?? nA : nA ?? fA;
  const surprisePct = epsE != null && epsA != null && epsE !== 0
    ? ((epsA - epsE) / Math.abs(epsE)) * 100
    : useFh ? null : num(nq.surprisePct);
  return { epsE, epsA, surprisePct, source: epsE == null ? null : useFh ? "finnhub" : "nasdaq" };
}

// ── 0035: judge a print against the bar set BEFORE it ────────────────────
// Once a company reports, Finnhub revises its consensus toward the actual: Visa's Q3 2026 estimate read
// $3.5055 against a $3.48 print, while the pre-report consensus was $3.43. That turned beats into
// "misses" (V, MA, ABBV, VZ…) and pulled the season's revenue beat rate down to ~44%. So after a print,
// prefer (1) our own snapshot of Finnhub's estimate taken before the report, else (2) Nasdaq's
// pre-report EPS consensus when it's on the same basis, and (3) never call revenue a miss on a figure
// that may have been revised (within 1% below the actual's estimate, with no snapshot).

/** Largest |a / b − 1| at which two EPS estimates for the same quarter count as the same basis. */
export const EPS_BASIS_MAX = 0.2;
/** A revenue shortfall this small, against an estimate that may have been revised after the print, isn't called a miss. */
export const REV_REVISED_BAND = 0.01;

export const sameEpsBasis = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && Number.isFinite(a) && Number.isFinite(b) && a !== 0 && b !== 0 && Math.sign(a) === Math.sign(b) && Math.abs(a / b - 1) <= EPS_BASIS_MAX;

/** Pre-report estimates for one day, by symbol. */
/** 0243: `at` = the day a pre-print consensus was read (a dated seed a bare company-dated row may show); `src` = where, for a hand entry. */
export interface EstEntry { eE: number | null; rE: number | null; at?: string; src?: string }
export type EstSnapshot = Record<string, EstEntry>;

/**
 * Before the print (`record`: days after today only): record each row's estimate (`updates` holds the entries that are new or changed,
 * so the caller writes only those).
 * After it: swap in the snapshot (`pr: "s"`), else Nasdaq's pre-report EPS consensus when it agrees on
 * basis (`pr: "n"`). `usd(s)` guards Nasdaq's dollar figures against home-currency estimates.
 */
/**
 * Two figures for one quarter's EPS in the same unit (0046). Only share-class symbols are checked: a figure cached
 * before the rescale is `div`× off. Every other symbol passes (a tiny EPS really can be revised 0.01 → 0.12).
 */
export const sameEpsUnit = (symbol: string, a: number | null | undefined, b: number | null | undefined) => {
  const c = SHARE_CLASS[symbol];
  if (!c || a == null || b == null || a === 0 || b === 0) return true;
  const r = Math.abs(a / b);
  return r < Math.sqrt(c.div) && 1 / r < Math.sqrt(c.div);
};

/** 0049: a reported row whose EPS is on another basis from its estimate carries Nasdaq's figure (`nE`) when that matches the actual's basis. */
function withNasdaqBasis(e: EarningsEvent, n: number | undefined, usd: (s: string) => boolean): EarningsEvent {
  if (n == null || e.eA == null || e.eE == null || !usd(e.s) || sameEpsBasis(e.eA, e.eE) || sameEpsBasis(e.eE, n) || !sameEpsBasis(e.eA, n)) return e;
  return { ...e, nE: n };
}

/** 0049: a reported row on a different EPS basis from its estimate, which Nasdaq's day calendar may settle. */
export const needsEpsBasis = (e: Pick<EarningsEvent, "eA" | "eE">, snapE?: number | null) =>
  e.eA != null && (snapE ?? e.eE) != null && !sameEpsBasis(e.eA, snapE ?? e.eE);

/**
 * Only a complete snapshot (every figure the row has) counts as the pre-report bar, and only in the row's unit: a
 * snapshot recorded before a share-class rescale (0046, BRK.B) is 1,500× off, not drift. 0120: the ticker sheet asks
 * the same question, so the sheet and the calendar never judge one report against two bars.
 */
export const snapIsBar = (e: Pick<EarningsEvent, "s" | "eE" | "rE">, s: { eE: number | null; rE: number | null } | undefined): s is { eE: number | null; rE: number | null } =>
  !!s && (s.eE != null || s.rE != null) && (s.eE != null || e.eE == null) && (s.rE != null || e.rE == null) && sameEpsUnit(e.s, s.eE, e.eE);

/**
 * 0058: a row judged against Nasdaq's estimate (`pr: "n"`) is judged against Nasdaq's actual for the same quarter
 * too (`nA`), because the two feeds' EPS bases differ by 5–25% for many names (LITE: Finnhub $4.57 against
 * Nasdaq's $3.82 estimate, while Nasdaq's own actual is $3.76). `nA` is set only when it differs from `eA`;
 * `null` means Nasdaq has no actual for the row yet (its day calendar posts them 1–2 days after
 * the report), so the row isn't judged until it does. `act === null`: the day's actuals aren't posted at all.
 */
function withNasdaqActual(e: EarningsEvent, act: Record<string, number> | null | undefined): EarningsEvent {
  if (act === undefined || e.eA == null) return e;
  const a = act?.[e.s];
  if (a == null) return { ...e, nA: null };
  return Math.abs(a - e.eA) < 0.005 ? e : { ...e, nA: a };
}

export function applyPreReport(events: EarningsEvent[], snap: EstSnapshot, nasdaqEps: Record<string, number> = {}, usd: (s: string) => boolean = () => true, record = true, nasdaqAct?: Record<string, number> | null): { events: EarningsEvent[]; updates: EstSnapshot } {
  const updates: EstSnapshot = {};
  const out = events.map((e) => {
    if (e.eA == null && e.rA == null) {
      const was = snap[e.s];
      // `record` is false from report day on: Finnhub can revise before the actual lands.
      if (record && (e.eE != null || e.rE != null)) {
        if (!was || was.eE !== e.eE || was.rE !== e.rE) updates[e.s] = { eE: e.eE ?? null, rE: e.rE ?? null };
      }
      return e;
    }
    const s = snap[e.s];
    if (s && snapIsBar(e, s)) return withNasdaqBasis({ ...e, eE: s.eE, rE: s.rE, pr: "s" as const }, nasdaqEps[e.s], usd);
    const n = nasdaqEps[e.s];
    if (n != null && usd(e.s) && sameEpsBasis(n, e.eE)) return withNasdaqActual({ ...e, eE: n, pr: "n" as const }, nasdaqAct);
    return withNasdaqBasis(e, n, usd);
  });
  return { events: out, updates };
}

/** 0158: a company-dated report with no pre-report snapshot, whose feed estimate isn't Nasdaq's consensus figure (more
 *  than sameActual's band apart: GME $0.298 against $0.20). Its Nasdaq pair is then shown, never graded, on the calendar
 *  and the sheet alike. Within the band (LULU $1.13 against $0.99, URBN, KSS near zero), Nasdaq's pair is graded on both. */
export const moveEstimatesDisagree = (feedE: number | null | undefined, nqE: number | null | undefined) => fin(feedE) && fin(nqE) && !sameActual(feedE, nqE);

/**
 * 0161: the feed's own actual for a report, as the calendar's cached row holds it, when the sheet's `symbol=` copy has
 * none yet (AVGO Dec 9: the row's $3.91, the 8-K's non-GAAP figure, beside Nasdaq's normalized $3.60). Only a figure
 * that is the feed's and not Nasdaq's: a row on Nasdaq's own pair (`pr: "n"` with no separate `nA`, THO's $0.03 from
 * `fillMovedFigures`) gives none, and neither does an `eA` within half a cent of Nasdaq's actual (`nqA`), which may be
 * Nasdaq's figure filled in, and would read the same either way.
 */
export function calendarFeedActual(row: Pick<EarningsEvent, "eA" | "pr" | "nA" | "ec" | "o" | "rA"> | null | undefined, nqA: number | null | undefined): number | null {
  if (!row || !fin(row.eA) || (row.ec && row.ec !== "USD")) return null;
  if (row.pr === "n" && row.nA === undefined) return null;
  // #319 residual: `fillMovedFigures`'s snapshot fill (a company-dated `o` row, `pr: "s"`, no revenue actual) carries
  // Nasdaq's day-calendar actual, which can sit a cent or more off its surprise table's: never the feed's.
  if (row.pr === "s" && row.o && row.rA == null) return null;
  if (fin(nqA) && Math.abs(row.eA - nqA) < 0.005) return null;
  return row.eA;
}

/**
 * 0097: a company-dated row (`o`) the override moved onto `day` from another feed day never met `day`'s pre-report step
 * (`preReportDay` runs per feed day, before `applyToEvents`), so it stayed "Figures pending" after the company reported.
 * Such a row with no figures takes Nasdaq's pair for `day` (pre-report consensus and the actual, one source, `pr: "n"`,
 * as 0072's settlePastRow does), never Finnhub's estimate as revised after the print. Only with both of Nasdaq's
 * figures; anything else is left as it was. A row whose estimates aren't dollars (`usd` false: PDD, yuan per share)
 * takes the pair whole, in dollars per ADR (`ec: "USD"`): both figures from one source on one basis (0094's
 * same-source rule), and the yuan revenue estimate is dropped so the row never mixes currencies. `only` limits it to those symbols (the release-eve
 * pass, where `nq` is the weekday before `day`: Helmerich & Payne released Nov 18 after the close, called Nov 19).
 */
export function fillMovedFigures(events: EarningsEvent[], day: string, nq: { e: Record<string, number>; a: Record<string, number> | null }, usd: (s: string) => boolean, only?: Set<string>, snap?: (e: EarningsEvent) => { eE: number | null; rE: number | null } | undefined, feedE?: (e: EarningsEvent) => number | null | undefined): EarningsEvent[] {
  if (!nq.a) return events;
  return events.map((e) => {
    if (!e.o || e.d !== day || (only && !only.has(e.s)) || e.eA != null || e.rA != null || e.c) return e;
    const a = nq.a?.[e.s], est = nq.e[e.s];
    if (a == null || est == null) return e;
    const { nA: _nA, nE: _nE, sd: _sd, ...rest } = e;
    if (usd(e.s)) {
      // 0158: the feed's estimate recorded before the print (0035, `EST` of the feed's day: `sd`) is the bar, as the
      // ticker sheet's `pickConsensus` takes it, so the row and the sheet grade one report against one estimate
      // (LULU: the sheet's $1.13 snapshot against the row's Nasdaq $0.99, "beat by 4%" beside "beat by 19%").
      const s = snap?.(e);
      // 0158 bounce 1 (THO): a snapshot pair that can't be graded ($0.158 → $0.03) gives way to Nasdaq's own pair, as the
      // sheet's 0120 rule swaps it ($0.17 → $0.03), so both read one estimate; the override's `ob` mark still stands.
      // The same test as the sheet's, whether or not Nasdaq's own pair can be graded; the snapshot's revenue bar stays.
      if (s && s.eE != null && snapIsBar(e, s) && epsVerdict({ eA: a, eE: s.eE, nE: est }).v === "not-comparable") return { ...rest, eA: a, eE: est, rE: s.rE, pr: "n" as const, ...(e.ob ? { ob: 1 as const } : {}) };
      if (s && s.eE != null && snapIsBar(e, s)) return withNasdaqBasis({ ...rest, eA: a, eE: s.eE, rE: s.rE, pr: "s" as const, ...(e.ob ? { ob: 1 as const } : {}) }, est, usd);
      // 0125: a dollar feed estimate on another basis from Nasdaq's consensus (ZS, CRWD Nov 23) marks the pair `ob`, and
      // an override's `basis: "differs"` mark (set before this) stays. 0158: with no snapshot, so does a feed estimate
      // that isn't Nasdaq's figure (GME $0.298 against $0.20): the sheet then reads Nasdaq's pair as "basis differs" too
      // (`moveEstimatesDisagree`), never a 50% beat on one page and a 1% beat on the other.
      // A row built without the feed's row (0085) takes the feed's estimate from `feedE` for this check only.
      const fE = e.eE ?? feedE?.(e);
      return { ...rest, eA: a, eE: est, pr: "n" as const, ...(e.ob || feedEstOffBasis(fE, est) || moveEstimatesDisagree(fE, est) ? { ob: 1 as const } : {}) };
    }
    // A non-dollar estimate (PDD's yuan) is another currency, not evidence about the basis.
    return { ...rest, eA: a, eE: est, rE: null, rA: null, pr: "n" as const, ec: "USD" as const };
  });
}

const dayFigure = (v: unknown) => parseFloat(String(v ?? "").replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
function dayColumn(body: any, key: "epsForecast" | "eps"): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of body?.data?.rows ?? []) {
    const v = dayFigure(r?.[key]);
    if (typeof r?.symbol === "string" && Number.isFinite(v)) out[r.symbol] = v;
  }
  return out;
}
/** Nasdaq's day calendar (`/api/calendar/earnings?date=`) → symbol → pre-report EPS consensus. */
export const nasdaqDayEps = (body: any): Record<string, number> => dayColumn(body, "epsForecast");
/**
 * 0058: the same call's reported EPS (`eps`), on the basis of its own consensus.
 * 0097: only an `eps` Nasdaq has judged. Before a name's actual posts, a day that already has an `eps` column can hold
 * last year's EPS in it (ROST $1.58, GAP $0.62 on Nov 19, while the posted figures were $1.91 and $0.82), and the
 * Worker cached that copy. A judged row carries `surprise` = (eps − epsForecast) / |epsForecast| in % (ROST 3.24),
 * or "N/A" when the two are equal (HD $3.86 vs $3.86). Anything else (no forecast, N/A with a gap, a surprise that
 * doesn't fit) is left out, so the row stays "Figures pending" rather than showing a figure we can't vouch for.
 */
export function nasdaqDayActuals(body: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of body?.data?.rows ?? []) {
    const a = dayFigure(r?.eps), f = dayFigure(r?.epsForecast), s = parseFloat(String(r?.surprise ?? ""));
    if (typeof r?.symbol !== "string" || !Number.isFinite(a) || !Number.isFinite(f)) continue;
    if (judgedDayEps(a, f, Number.isFinite(s) ? s : null)) out[r.symbol] = a;
  }
  return out;
}
/** 0097: an `eps` that agrees with its own `surprise` (Nasdaq rounds it to 2 places; allow half a point or 2% of it). */
export function judgedDayEps(a: number, f: number, surprisePct: number | null): boolean {
  if (surprisePct == null) return Math.abs(a - f) < 0.005;
  if (Math.abs(f) < 0.005) return false;
  const pct = ((a - f) / Math.abs(f)) * 100;
  return Math.abs(pct - surprisePct) <= Math.max(0.5, Math.abs(surprisePct) * 0.02);
}

// ── 0049: an EPS actual on the estimate's basis ─────────────────────────
// Finnhub's EPS estimate and actual aren't always the same measure: a REIT's actual is FFO while the
// estimate is GAAP net income per share (UDR "$0.14 → $0.65, +377%" was an in-line quarter), an ADR's
// actual can be per ADR against a per-share estimate (TM, 10×), and a GAAP actual can sit against an
// adjusted consensus (UBER $0.25 vs $0.94). Those rows led Retrace's "biggest" lists. Outside EPS_BAND we
// judge against Nasdaq's pre-report consensus if it is on the actual's basis, else not at all.

/** actual / estimate inside this range counts as the same basis. Tuned on Oct 19–Nov 10 2026: 34 of 482 tracked rows fall outside, nearly all basis mixes (UDR, CPT, TM, EIX, UBER) or near-zero estimates. */
export const EPS_BAND: readonly [number, number] = [0.5, 2];
/** Both figures within this of zero: the direction is meaningful, a percentage of the base isn't. */
export const EPS_NEAR_ZERO = 0.1;
/**
 * 0094: an estimate and an actual from the same table (Nasdaq's own `earnings-surprise` row) are one basis, so outside
 * EPS_BAND they're still judged when the dollar gap is under this. It catches turnarounds and low bases (KSS −$0.19 →
 * $0.10, $0.55 → $1.28; ASAN −$0.14 → −$0.06) and keeps the GAAP-vs-adjusted mixes Nasdaq's own table also holds
 * (CRM $2.35 → $4.95, WDAY $1.26 → $2.58). Tuned on Nov 20 – Dec 3 2026: the largest real gap was $0.73, the
 * smallest mix $1.32.
 */
export const EPS_SAME_SOURCE_GAP = 1;
/** 0094: …and the gap is at most the actual's size or this, so a near-zero GAAP print against an adjusted estimate ($0.80 → −$0.10) stays "basis differs". */
const EPS_SAME_SOURCE_LOW = 0.5;
/** 0094: below this base, or across a sign change, a same-source surprise isn't a percentage. */
const EPS_SMALL_BASE = EPS_NEAR_ZERO * 3;

export interface EpsJudgment {
  /** null = nothing to judge yet. */
  v: "beat" | "miss" | "not-comparable" | null;
  /** The estimate it was judged against. */
  est: number | null;
  /** Signed surprise in % of `est`; null when not judged or when both figures are near zero. */
  pct: number | null;
  /** Judged against Nasdaq's consensus because Finnhub's estimate is on another basis. */
  via?: "nasdaq";
  /** 0058: the actual it was judged with, when that isn't the shown `eA` (Nasdaq's actual, on its estimate's basis). */
  act?: number;
  /** 0058: the estimate is Nasdaq's and Nasdaq's actual isn't posted yet, so the report isn't judged yet. */
  pending?: true;
  /** 0140: not comparable because the actual is in another currency (`ac`), not because of its basis. */
  fx?: true;
}

/** 0058: " vs $X expected" for a title or share line, on one basis: the judged pair's actual is named, a pending pair says nothing. */
export function vsExpected(r: { epsA: number | null; epsE: number | null; nE?: number | null; nA?: number | null; reit?: boolean; ac?: string; same?: "nasdaq"; ob?: 1 }, fmt: (v: number) => string, estFmt: (v: number) => string = fmt): string {
  const j = epsVerdict({ eA: r.epsA, eE: r.epsE, nE: r.nE, nA: r.nA, reit: r.reit, ac: r.ac, same: r.same, ob: r.ob });
  // 0140: an actual in another currency is never set beside the estimate.
  if (j.pending || j.fx || j.est == null || r.epsA == null) return "";
  return j.act != null ? ` (${fmt(j.act)} on the estimate's basis) vs ${fmt(j.est)} expected` : ` vs ${j.via ? fmt(j.est) : estFmt(r.epsE as number)} expected`;
}

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** Same sign and actual/estimate inside EPS_BAND. */
export const epsInBand = (a: number | null | undefined, e: number | null | undefined) =>
  fin(a) && fin(e) && e !== 0 && Math.sign(a) === Math.sign(e) && a / e >= EPS_BAND[0] && a / e <= EPS_BAND[1];
const judge = (a: number, e: number, pct = true): EpsJudgment => ({ v: a >= e ? "beat" : "miss", est: e, pct: pct && e !== 0 ? ((a - e) / Math.abs(e)) * 100 : null });

/**
 * One EPS judgment for every surface. `nE`: Nasdaq's pre-report consensus for the same quarter, when known.
 * `reit`: a REIT, whose actual is often FFO against a GAAP estimate even inside EPS_BAND (PSA $2.42 → $4.34
 * Core FFO, "+80%"), so it only counts as the same basis within EPS_BASIS_MAX.
 */
export function epsVerdict(e: { eA: number | null | undefined; eE: number | null | undefined; nE?: number | null; nA?: number | null; reit?: boolean; /** 0125: Nasdaq's pair replaced a feed estimate on another basis. */ ob?: 1; /** 0094: both figures come from Nasdaq's own row for the quarter. */ same?: "nasdaq"; /** 0094: "n" = a calendar row judged on Nasdaq's estimate and actual (0058), so one source too. */ pr?: string; /** 0140: the actual is in this currency, not the estimate's. */ ac?: string }): EpsJudgment {
  const { eA, eE, nE } = e;
  if (!fin(eA) || !fin(eE)) return { v: null, est: fin(eE) ? eE : null, pct: null };
  // 0140: an actual in another currency from its estimate (VinFast's dong against a dollar consensus) is never judged,
  // and it's a currency difference, not a basis one (0125).
  if (e.ac !== undefined) return { v: "not-comparable", est: eE, pct: null, fx: true };
  // 0058: an estimate from Nasdaq is judged with Nasdaq's actual, never against the other feed's figure.
  // No Nasdaq actual yet: nothing to judge yet (not "basis differs": Nasdaq posts it a day or two later).
  if (e.nA === null) return { v: null, est: eE, pct: null, pending: true };
  // 0125: Nasdaq's pair took the place of a feed estimate on another basis (ZS $1.19 adjusted vs $0.12): it isn't the
  // Street's bar, so neither the same-source nor the near-zero rule may judge it. The sheet reads "basis differs" too.
  if (e.ob) return { v: "not-comparable", est: eE, pct: null };
  if (fin(e.nA)) {
    // 0094: `nA` exists only on a `pr: "n"` row, so Nasdaq's estimate meets Nasdaq's own actual: one source.
    const j = epsVerdict({ eA: e.nA, eE, reit: e.reit, same: "nasdaq" });
    return j.v === "beat" || j.v === "miss" ? { ...j, act: e.nA } : j;
  }
  // Nasdaq's figure on the actual's basis wins over a Finnhub estimate that's well apart from both (UDR, PSA).
  if (fin(nE) && sameEpsBasis(eA, nE) && !sameEpsBasis(eE, nE) && !sameEpsBasis(eA, eE)) return { ...judge(eA, nE), via: "nasdaq" };
  const tiny = Math.abs(eE) < EPS_NEAR_ZERO;
  if (e.reit ? sameEpsBasis(eA, eE) : epsInBand(eA, eE)) return judge(eA, eE, !tiny);
  if (tiny && Math.abs(eA) < EPS_NEAR_ZERO) return judge(eA, eE, false);
  // 0094: one source's own pair, a small dollar gap: a turnaround or a low base, not a basis mix.
  const gap = Math.abs(eA - eE);
  if ((e.same === "nasdaq" || e.pr === "n") && !e.reit && gap < EPS_SAME_SOURCE_GAP && gap <= Math.max(EPS_SAME_SOURCE_LOW, Math.abs(eA))) return judge(eA, eE, Math.abs(eE) >= EPS_SMALL_BASE && Math.sign(eA) === Math.sign(eE));
  return { v: "not-comparable", est: eE, pct: null };
}

export const epsJudged = (j: EpsJudgment) => j.v === "beat" || j.v === "miss";

/**
 * A report's result, the one rule for every surface (the calendar chip, 0020's weekly recap): beat = EPS and revenue
 * both clear consensus; miss = both fall short; mixed otherwise. Revenue that isn't comparable with its estimate
 * (another basis or currency) is ignored; an EPS that isn't (0049) leaves the report unjudged. `reit` and `cur` are
 * the company's (a REIT's actual is often FFO; `cur` is the row's estimate currency).
 */
export function reportResult(e: EarningsEvent, reit: boolean, cur: Currency | null | undefined): "beat" | "mixed" | "miss" | null {
  if (e.eA == null) return null;
  const ev = epsVerdict({ ...e, reit }).v;
  const epsBeat = ev === "beat" ? true : ev === "miss" ? false : null;
  const rv = revenueVerdict(e, cur);
  const revBeat = rv === "beat" ? true : rv === "miss" ? false : null;
  if (epsBeat == null) return null;
  if (revBeat == null) return epsBeat ? "beat" : "miss";
  if (epsBeat && revBeat) return "beat";
  if (!epsBeat && !revBeat) return "miss";
  return "mixed";
}

/** A sheet history row through epsVerdict: a basis mix loses its surprise and says so; a Nasdaq-judged row takes Nasdaq's estimate. */
/** `same`: the row's estimate and actual are both Nasdaq's own (0094). */
export function judgeReaction<T extends { epsE: number | null; epsA: number | null; surprisePct: number | null }>(h: T, nE?: number | null, reit?: boolean, nA?: number | null, same?: boolean): T & { basis?: "differs" } {
  const j = epsVerdict({ eA: h.epsA, eE: h.epsE, nE, nA, reit, ...(same ? { same: "nasdaq" as const } : {}) });
  if (j.v === "not-comparable") return { ...h, surprisePct: null, basis: "differs" as const };
  // 0058: the history table shows a same-source pair (as Nasdaq's own rows do), so the beat count can't mix feeds.
  // Not judged yet: no estimate on the actual's basis to show.
  if (j.pending) return { ...h, epsE: null, surprisePct: null };
  if (j.act != null) return { ...h, epsA: j.act, surprisePct: j.pct };
  if (j.via) return { ...h, epsE: j.est, surprisePct: j.pct };
  if (j.v && j.pct == null) return { ...h, surprisePct: null };
  return h;
}

/**
 * 0049: evidence that a REIT's feed estimate is on another basis from what it reports (FFO vs net income a share):
 * one of its last two reports couldn't be judged, or the upcoming estimate is outside EPS_BAND of the latest actual
 * (UDR: $0.14 for Q4 against Q3's $0.67 FFO, while Q3 itself was judged against Nasdaq's $0.64 and carries no flag).
 */
export function reitEstimateOffBasis(history: { epsA: number | null; basis?: "differs" }[], nextEpsE: number | null | undefined): boolean {
  if (history.slice(0, 2).some((h) => h.basis)) return true;
  const last = history.find((h) => h.epsA != null)?.epsA;
  return fin(nextEpsE) && fin(last) && Math.abs(last) >= EPS_NEAR_ZERO && !epsInBand(last, nextEpsE);
}

/** Brokers and listing sites in the Real Estate sector report ordinary EPS; the rest are REITs, which report FFO. */
const NOT_REIT = new Set(["CBRE", "CSGP", "OPEN", "Z", "ZG", "RDFN", "COMP", "JLL", "CWK"]);
/** A REIT: its own per-share measure is FFO, so a GAAP EPS estimate isn't the bar it reports against. */
export const isReit = (symbol: string, sector: string | null | undefined, industry?: string | null) =>
  !NOT_REIT.has(symbol) && (sector === "Real Estate" || /\bREIT\b/.test(industry ?? ""));
