import { currencyName, epsIn } from "./currency";
import { epsVerdict, vsExpected } from "./compare";
import { tradingDaysSince } from "./pending";
import type { Reaction, TickerResponse } from "./types";

/**
 * 0039: once a company has reported, the sheet, The Read and the share card say so the same day.
 *
 * Finnhub's `symbol=` row for today (or the calendar's cached day) carries the actual within minutes of the
 * print, but Nasdaq's report history (where the sheet's `history` comes from) lags a day or more. Without
 * this, a company that reported at 7 am still "reports today" and "Wall Street expects" until NY midnight.
 */

/** A report day's row, from Finnhub's `symbol=` calendar or the calendar route's cached day. */
export interface DayRow { date: string; hour: string; quarter: number; year: number; eE: number | null; eA: number | null; rE: number | null; rA: number | null; /** 0049: the calendar row's Nasdaq figure on the actual's basis. */ nE?: number; /** 0058: Nasdaq's actual on the estimate's basis (EarningsEvent.nA). */ nA?: number | null; /** 0087: the estimate is the pre-report bar (snapshot or Nasdaq's), as on the calendar. */ pr?: "s" | "n"; /** 0158: the calendar row's `ob`: never graded. */ ob?: 1 }

export type Outcome = { kind: "reported"; row: DayRow } | { kind: "results-pending"; row: DayRow } | null;

/** Minutes after NY midnight by which a session's results are normally out. Unknown session: never assume. */
const OUT_BY: Record<string, number> = { bmo: 9 * 60 + 30, dmh: 16 * 60, amc: 17 * 60 };

/** True once a report day's session is over in New York (`nowMin` = minutes after NY midnight). */
export const sessionPassed = (hour: string, nowMin: number) => OUT_BY[hour] != null && nowMin >= OUT_BY[hour];

/**
 * What happened to a report on or before `today`.
 * - Figures in (EPS or revenue actual): reported.
 * - Today, session over, no figures: results pending (never "expects").
 * - An earlier day with no figures: results pending; callers only pass such rows inside the grace window,
 *   after which 0038's overdue treatment takes over.
 * - Otherwise (later today, or a future day): null, still upcoming.
 */
export function reportOutcome(row: DayRow | null | undefined, today: string, nowMin: number): Outcome {
  if (!row || !row.date || row.date > today) return null;
  if (row.eA != null || row.rA != null) return { kind: "reported", row };
  if (row.date < today || sessionPassed(row.hour, nowMin)) return { kind: "results-pending", row };
  return null;
}

/** "Just reported" stays up this many trading days after the print; after that the history row says it. */
export const JUST_DAYS = 3;

/** 0087: why a reported EPS isn't graded yet (Nasdaq posts its same-basis actual about a day after the print). */
export const NOT_GRADED_WHY = "Not graded yet: we're waiting for a second source to confirm the figures on the estimate's basis (usually by the next morning). Until then we don't call it a beat or a miss.";

/**
 * 0087: the sheet's "Just reported" Result cell. Never a bare "—": an actual that isn't judged yet, or has no estimate,
 * says so. `tone` is "pos"/"neg" for a beat/miss by a clear margin.
 */
/**
 * 0190: a report still bare this many trading days after its day isn't "not in yet": the release is out, and our sources
 * answered without its figures. Nasdaq's history lags a day at most (0087), so two trading days means they aren't coming.
 */
export const FIGURES_LATE_DAYS = 2;
export const figuresLate = (date: string, today: string) => !!date && date < today && tradingDaysSince(date, today) >= FIGURES_LATE_DAYS;
/** 0231: a reported row with no estimate: our sources lacked one (KBH's Dec 22 consensus never reached them), not "none exists". */
export const NO_ESTIMATE_WHY = "Our sources didn't carry an estimate for this report on the same basis as the company's figure, so we don't call it a beat or a miss.";
export const FIGURES_NOT_FOUND_WHY = "We couldn't find this report's figures in our sources. The company's release has them; we don't fill them in from anywhere else or guess.";

export function justResult(j: { epsA: number | null; epsE: number | null; nE?: number; nA?: number | null; reit?: boolean; ac?: string; same?: "nasdaq"; ob?: 1 }, late = false): { text: string; tone: "" | "pos" | "neg"; why?: string } {
  const jv = epsVerdict({ eA: j.epsA, eE: j.epsE, nE: j.nE, nA: j.nA, reit: j.reit, ac: j.ac, same: j.same, ob: j.ob });
  if (jv.fx) return { text: "Other currency", tone: "" }; // 0140
  const s = jv.pct;
  // 0165: the pair the card prints (Nasdaq's same-basis actual when there is one), so equal cents read in line.
  const flat = inLine(s, jv.act ?? j.epsA, jv.est);
  const tone = s == null || flat ? "" : s > 0 ? "pos" : "neg";
  if (jv.v === "not-comparable") return { text: "Different basis", tone: "" };
  if (jv.v) return { text: flat ? "In line with the estimate" : s == null ? (jv.v === "beat" ? "Above the estimate" : "Below the estimate") : s > 0 ? `Beat by ${s.toFixed(0)}%` : `Missed by ${Math.abs(s).toFixed(0)}%`, tone };
  if (j.epsA == null) return late ? { text: "Figures not found", tone: "", why: FIGURES_NOT_FOUND_WHY } : { text: "Figures not in yet", tone: "" };
  if (jv.pending) return { text: "Not graded yet", tone: "", why: NOT_GRADED_WHY };
  return { text: "No estimate in our sources", tone: "", why: NO_ESTIMATE_WHY };
}

/** Card headline and stat for a reported or due report (share card and story card), or null for a normal one. */
/** 0149: "GAAP " before "EPS" when the estimate is on another basis from the company's headline figure. */
export const estWord = (n: { estBasis?: { est: "gaap" | "adjusted" } } | null | undefined): string => (n?.estBasis ? `${n.estBasis.est === "gaap" ? "GAAP" : "adjusted"} ` : "");
/** 0149: ", not the adjusted figure it headlines" beside such an estimate. */
const otherHeadline = (n: { estBasis?: { headline: "gaap" | "adjusted" } } | null | undefined): string => (n?.estBasis ? `, not the ${n.estBasis.headline === "gaap" ? "GAAP" : "adjusted"} figure it headlines` : "");
/** 0162: " ($4.93 excludes …; the release says $5.66)" beside a graded figure the release doesn't print as such. */
export const printedNote = (j: { epsA: number | null; currency?: string; printed?: number; excludes?: string }): string =>
  j.printed != null && j.epsA != null && j.excludes ? ` (${epsIn(j.epsA, j.currency)} excludes ${j.excludes}; the release says ${epsIn(j.printed, j.currency)})` : "";
export function reportedCard(d: Pick<TickerResponse, "next" | "justReported">, today: string): { headline: string; stat: { label: string; value: string } } | null {
  const j = d.justReported;
  // 0162: a graded figure the release doesn't print (Costco's ex-items $4.93) is labelled so, and the card names the printed one.
  if (j && j.printed != null && j.epsA != null) return { headline: `Reported Q${j.quarter} ${j.date === today ? "today" : shortDay(j.date)} · release says ${epsIn(j.printed, j.currency)}`, stat: { label: "EPS EXCL. ONE-TIME ITEMS", value: epsIn(j.epsA, j.currency) } };
  if (j) return { headline: `Reported Q${j.quarter} ${j.date === today ? "today" : shortDay(j.date)}`, stat: { label: "EPS ACTUAL", value: j.epsA != null ? epsIn(j.epsA, j.ac ?? j.currency) : "—" } };
  if (d.next?.status === "results-pending") return { headline: `Q${d.next.quarter} results expected, none in yet`, stat: { label: `${estWord(d.next).toUpperCase()}EPS EST GOING IN`, value: d.next.epsE != null && !d.next.epsBasis ? epsIn(d.next.epsE, d.next.currency) : "—" } };
  // 0083: neither a report day nor an upcoming one: say only what's known.
  if (d.next?.status === "checking") return { headline: `Q${d.next.quarter}: no figures yet, date being checked`, stat: { label: `${estWord(d.next).toUpperCase()}EPS ESTIMATE`, value: d.next.epsE != null && !d.next.epsBasis ? epsIn(d.next.epsE, d.next.currency) : "—" } };
  return null;
}

/** 0142: a surprise smaller than this (in %) rounds to 0 and reads as in line, never "+0%" or "−0%". */
export const IN_LINE_PCT = 0.5;

/** 0165: an EPS as printed ("0.30", "-0.05"), the way `epsIn` writes it. */
const cents = (v: number) => { const b = Math.abs(v).toFixed(2); return v < 0 && /[1-9]/.test(b) ? `-${b}` : b; };
/** 0165: two EPS figures that print as the same cents ($0.30 and the feed's $0.298). */
export const sameCents = (a: number | null | undefined, e: number | null | undefined) =>
  a != null && e != null && Number.isFinite(a) && Number.isFinite(e) && cents(a) === cents(e);
/**
 * 0142 + 0165: a graded surprise reads "in line" when it's within `IN_LINE_PCT`, or when the actual and the estimate
 * print as the same cents: "$0.30 against $0.30, a beat of 1%" can't be read. `a`/`e` are the figures shown.
 */
export const inLine = (s: number | null, a?: number | null, e?: number | null) => (s != null && Math.abs(s) < IN_LINE_PCT) || sameCents(a, e);

/**
 * 0142: the calendar row's result chip. A surprise that rounds to 0% is "in line" in a neutral chip (the same
 * half-percent rule as The Read and the sheet); otherwise the verdict and the EPS surprise to the whole percent.
 */
export function resultChip(r: "beat" | "mixed" | "miss", s: number | null, a?: number | null, e?: number | null): { text: string; tone: "beat" | "mixed" | "miss" | "inline" } {
  if (inLine(s, a, e)) return { text: "in line", tone: "inline" };
  if (s == null) return { text: r, tone: r };
  return { text: `${r} ${s > 0 ? "+" : "-"}${Math.round(Math.abs(s))}%`, tone: r };
}

/**
 * 0151: a history row's verdict by the same half-percent rule as the chips: a surprise within `IN_LINE_PCT` (or
 * equal figures with no percentage) is "inline", neither a beat nor a miss. null when the row isn't judged
 * (basis differs, or a figure is missing). The beat record, the sheet's colours and the setup grade's input all
 * count through this, so no count can disagree with the chips on the same page.
 */
export function historyTone(r: Pick<Reaction, "epsE" | "epsA" | "surprisePct" | "basis">): "beat" | "miss" | "inline" | null {
  if (r.basis || r.epsE == null || r.epsA == null) return null;
  if (inLine(r.surprisePct, r.epsA, r.epsE)) return "inline";
  if (r.surprisePct != null) return r.surprisePct > 0 ? "beat" : "miss";
  return r.epsA > r.epsE ? "beat" : "miss";
}

/** 0151: the beat record over judged history rows: beats, in-line reports and misses, by `historyTone`. */
export function beatRecord(history: Pick<Reaction, "epsE" | "epsA" | "surprisePct" | "basis">[]): { beats: number; inLine: number; misses: number; total: number } {
  const r = { beats: 0, inLine: 0, misses: 0, total: 0 };
  for (const h of history) {
    const t = historyTone(h);
    if (!t) continue;
    r.total++;
    if (t === "beat") r.beats++; else if (t === "miss") r.misses++; else r.inLine++;
  }
  return r;
}

/** 0151: a beat record. 0169: `of` is how many recent reports the history lists with an actual, graded or not (no estimate, or one on another basis). */
export type RecordCount = { beats: number; total: number; inLine?: number; before?: string; of?: number };
/** 0169: the one graded report's result, for a record of a single report. */
/** Upper-cases the first letter (the unfurl's "Beat 1 of its last 4"). */
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const oneTone = (b: RecordCount) => (b.beats ? "beat" : b.inLine ? "inline" : "miss");

/**
 * 0151: the record in a few words for the unfurl, the sheet's share line and the AI facts, verb first:
 * "beat 1 of its last 4, 2 in line". 0169: a single graded report is said as its result ("in line with the estimate
 * in its only graded report"), never "0 of its last 1".
 */
export const recordShort = (b: RecordCount) => {
  const tail = b.before ? " before this report" : "";
  if (b.total >= 2) return `beat ${b.beats} of its last ${b.total}${b.inLine ? `, ${b.inLine} in line` : ""}${tail}`;
  if (b.total === 1) return `${{ beat: "beat the estimate", inline: "came in line with the estimate", miss: "missed the estimate" }[oneTone(b)]} in its only graded report${b.before ? " before this one" : ""}`;
  return "no graded reports yet";
};

/** 0169: the sheet's "How it's reacted" header: "1/4 beats · 2 in line", or "1 graded report · in line". */
export const recordHead = (b: RecordCount) =>
  b.total >= 2 ? `${b.beats}/${b.total} beats${b.inLine ? ` · ${b.inLine} in line` : ""}`
  : b.total === 1 ? `1 graded report · ${{ beat: "beat", inline: "in line", miss: "miss" }[oneTone(b)]}`
  : "recent reports";

/** 0169: a card's record stat: "1 of 4" under "BEAT RECORD", or the single result under "ONE GRADED REPORT". */
export const recordStat = (beats: number | null, total: number | null, inLine = 0): { label: string; value: string } | null =>
  beats == null || !total ? null
  : total === 1 ? { label: "ONE GRADED REPORT", value: { beat: "Beat", inline: "In line", miss: "Miss" }[oneTone({ beats, total, inLine })] }
  : { label: inLine ? `BEATS · ${inLine} IN LINE` : "BEAT RECORD", value: `${beats} of ${total}` };

/** 0151: The Read's sentence for the record. 0169: a single graded report gets its own sentence. */
export const recordLine = (b: RecordCount): string => {
  if (b.total === 1) {
    const verb = { beat: "beat it", inline: "came in line with it", miss: "missed it" }[oneTone(b)];
    const which = b.of && b.of > 1 ? `of its last ${b.of} reports` : null;
    if (b.before) return `Before the ${shortDay(b.before)} report, which isn't counted yet, only one ${which ?? "earlier report"} had an estimate we could grade it against, and that one ${verb}.`;
    // An ungraded report may have no estimate (GME) or one on another basis (CRWD's GAAP-style rows): "to grade it against" covers both.
    return `Only one ${which ?? "recent report"} has an estimate we can grade it against, and that one ${verb}.`;
  }
  if (!b.total) return "None of its recent reports has an estimate in our data, so there's no record to grade.";
  return b.before
    // 0157: the report just out isn't in the history yet, so the record is said to stop before it, never as if it were the latest.
    ? `Before the ${shortDay(b.before)} report, which isn't counted yet, it had beaten the estimate in ${b.beats} of its last ${b.total}${b.inLine ? `, and come in line with it in ${b.inLine}` : ""}.`
    : `It has beaten the estimate in ${b.beats} of its last ${b.total} reports${b.inLine ? `, and come in line with it in ${b.inLine}` : ""}.`;
};

/** 0142: a history row's surprise to one decimal, or "in line" when it would print "+0.0%"; "—" when unknown. The cell keeps the exact figure; `historyTone` sets its (neutral) colour. */
export const surpriseCell = (s: number | null | undefined) => (s == null ? "—" : Math.abs(s) < 0.05 ? "in line" : `${s > 0 ? "+" : "-"}${Math.abs(s).toFixed(1)}%`);

/** Signed surprise in % of the estimate, or null when either side is missing. */
export const surprisePct = (est: number | null, act: number | null) => (est != null && act != null && est !== 0 ? ((act - est) / Math.abs(est)) * 100 : null);

const WHEN: Record<string, string> = { bmo: "before the opening bell", amc: "after the close", dmh: "during market hours", "": "" };
const shortDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const longDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const onDay = (d: string, today: string) => (d === today ? `today (${longDay(d)})` : `on ${longDay(d)}`);

/** The Read's opening line for a just-reported quarter, in the past tense. `fmt` formats an EPS in its currency. */
export function reportedLine(name: string, r: { date: string; session: string; quarter: number; epsE: number | null; epsA: number | null; nE?: number; nA?: number | null; reit?: boolean; /** 0140: the actual's currency when it isn't the estimate's. */ ac?: string; /** 0141: Nasdaq's own pair (0094). */ same?: "nasdaq"; /** 0158: see TickerResponse.justReported.ob. */ ob?: 1 }, today: string, fmt: (v: number) => string, actFmt: (v: number) => string = fmt): string {
  const when = [onDay(r.date, today), WHEN[r.session] ?? ""].filter(Boolean).join(" ");
  const head = `${name} reported Q${r.quarter} ${when}`;
  // 0190: two trading days on, the figures aren't late: our sources answered without them.
  if (r.epsA == null) return figuresLate(r.date, today) ? `${head}; we couldn't find its per-share result in our sources, so check the company's release for it.` : `${head}; the per-share result isn't in our data yet.`;
  // 0140: a currency difference, not a basis one: each figure in its own currency, and no beat or miss.
  if (r.ac !== undefined) return `${head}: ${actFmt(r.epsA)} a share, in ${currencyName(r.ac)}.${r.epsE != null ? ` The ${fmt(r.epsE)} estimate is in US dollars, so the two aren't compared and we don't call it a beat or a miss.` : ""}`;
  const j = epsVerdict({ eA: r.epsA, eE: r.epsE, nE: r.nE, nA: r.nA, reit: r.reit, same: r.same, ob: r.ob });
  // 0049: an actual on another basis from its estimate (FFO vs net income, adjusted vs GAAP) is neither a beat nor a miss.
  if (j.v === "not-comparable") return `${head}: ${fmt(r.epsA)} a share. That figure isn't on the same basis as the ${fmt(r.epsE as number)} estimate (for example FFO or adjusted earnings against net income), so we don't call it a beat or a miss.`;
  // 0058: judged on the estimate's own basis (Nasdaq's actual against Nasdaq's estimate); the company's figure is named too.
  if (j.act != null && r.epsE != null && j.v) {
    const s = j.pct;
    const verdict = inLine(s, j.act, r.epsE) ? "in line with the estimate" : s == null ? (j.v === "beat" ? "above the estimate" : "below the estimate") : s > 0 ? `a beat of ${Math.abs(s).toFixed(0)}%` : `a miss of ${Math.abs(s).toFixed(0)}%`;
    return `${head}: ${fmt(r.epsA)} a share in our data feed. On the same basis as the ${fmt(r.epsE)} estimate it was ${fmt(j.act)} (Nasdaq's figures), ${verdict}.`;
  }
  const s = j.pct;
  // 0087: the pair isn't graded yet, and The Read says why, as the card beside it does.
  if (j.pending) return `${head}: ${fmt(r.epsA)} a share against ${fmt(r.epsE as number)} expected. It isn't graded yet: we're waiting for a second source to confirm the figures on the estimate's basis, usually by the next morning.`;
  if (r.epsE == null || j.v == null) return `${head}: ${fmt(r.epsA)} a share.`;
  const est = j.est ?? r.epsE;
  if (s == null) return `${head}: ${fmt(r.epsA)} a share against ${fmt(est)} expected, ${sameCents(r.epsA, est) ? "in line with" : j.v === "beat" ? "above" : "below"} the estimate.`;
  const verdict = inLine(s, r.epsA, est) ? "in line with the estimate" : s > 0 ? `a beat of ${Math.abs(s).toFixed(0)}%` : `a miss of ${Math.abs(s).toFixed(0)}%`;
  return `${head}: ${fmt(r.epsA)} a share against ${fmt(est)} expected${j.via ? " (Nasdaq's forecast on the same basis)" : ""}, ${verdict}.`;
}

/** The Read's opening line while the session has passed and the figures haven't arrived. Never future tense. */
export function pendingLine(name: string, r: { date: string; session: string; quarter: number }, today: string): string {
  const when = [WHEN[r.session] ?? "", onDay(r.date, today)].filter(Boolean).join(" ");
  // "Expected", not "due": the date is usually the feed's projection, not the company's (0038).
  return `${name}'s Q${r.quarter} results were expected ${when}; none are in our data yet.`;
}



/** The `/t/:sym` share description: the reported or pending line first, never "Street expects" once it's out. */
export function tickerShareDesc(name: string, d: Pick<TickerResponse, "next" | "justReported" | "beatRate" | "expectedMove" | "setup" | "compass">): string {
  const bits = [
    d.beatRate ? cap(recordShort(d.beatRate)) : null,
    d.expectedMove != null ? `typical move ±${d.expectedMove.toFixed(1)}%` : null,
    d.setup.grade ? `setup ${d.setup.grade}` : null,
    d.compass.grade ? `Compass quality ${d.compass.grade}` : null,
  ].filter(Boolean);
  const j = d.justReported;
  const lead = j
    ? ` — Reported Q${j.quarter} on ${shortDay(j.date)}${j.epsA != null ? `: ${epsIn(j.epsA, j.ac ?? j.currency)} EPS${(() => { const v = epsVerdict({ eA: j.epsA, eE: j.epsE, nE: j.nE, nA: j.nA, reit: j.reit, ac: j.ac, same: j.same, ob: j.ob }); return v.v === "not-comparable" ? "" : v.pending ? ", not graded yet" : vsExpected(j, (x) => epsIn(x, j.currency), (x) => `${epsIn(x, j.currency)}${j.estBasis ? ` ${estWord(j).trim()}` : ""}`); })()}${printedNote(j)}` : ""}`
    : d.next?.status === "results-pending" ? ` — Q${d.next.quarter} results expected, none in our data yet${d.next.epsE != null && !d.next.epsBasis ? ` (estimate going in ${epsIn(d.next.epsE, d.next.currency)} ${estWord(d.next)}EPS${otherHeadline(d.next)})` : ""}`
    : d.next?.status === "checking" ? ` — no Q${d.next.quarter} figures in our data yet; the report date is still being compared with Nasdaq's calendar`
    // 0182: the skipped quarter's date isn't known: said so, never the following quarter's projection.
    : d.next?.undated ? ` — Q${d.next.quarter} report date not found yet${d.next.around ? ` (usually ${d.next.around})` : ""}`
    : d.next?.epsE != null && !d.next.epsBasis ? ` — Street expects ${epsIn(d.next.epsE, d.next.currency)} ${estWord(d.next)}EPS${otherHeadline(d.next)}` : "";
  // 0059: a date the two calendars disagree on is said to be unconfirmed (overdue / closed rows never carry one).
  const nq = !j && d.next?.nasdaq && !d.next.status && !d.next.overdue && !d.next.closed ? d.next.nasdaq : null;
  // 0099: Nasdaq's day leads; the feed's projected day is named.
  const fdu = !j && !nq && d.next?.feedDay && !d.next.status && !d.next.overdue && !d.next.closed ? ` — report date unconfirmed (Nasdaq lists ${shortDay(d.next.date)}; the feed projects ${shortDay(d.next.feedDay)})` : "";
  const unconfirmed = fdu ? fdu : nq ? ` — ${nq.date === d.next!.date ? `report time unconfirmed (the feed and Nasdaq list ${shortDay(nq.date)} in different sessions)` : `report date unconfirmed (the feed says ${shortDay(d.next!.date)}; Nasdaq lists ${shortDay(nq.date)})`}` : "";
  // 0007: a projected date is said to be unconfirmed too.
  // 0114: a projection only for want of Nasdaq's day (not read yet) is said to be being checked, not unconfirmed.
  const projected = !j && !nq && !fdu && d.next?.projected && !d.next.status && !d.next.overdue && !d.next.closed ? (d.next.unchecked ? ` — report around ${shortDay(d.next.date)}, the time still being checked against Nasdaq's calendar` : ` — report expected around ${shortDay(d.next.date)}, date not yet confirmed by the company`) : "";
  // 0091: a date with no announced time, where the stock's past moves settle when the company usually reports.
  const n = d.next;
  const usual = !j && !nq && !fdu && !projected && n?.usual && !n.session && !n.status && !n.overdue && !n.closed ? ` — ${shortDay(n.date)}, time not announced (usually ${n.usual === "bmo" ? "before the open" : "after the close"}, going by its last reports)` : "";
  // 0141: a name that already ends in "." ("PVH Corp.") closes its own sentence, never "PVH Corp..".
  const end = (t: string) => (t.endsWith(".") ? t : `${t}.`);
  if (usual) return `${end(`${name}${usual}${lead ? `;${lead.replace(/^ —/, "")}` : ""}`)} ${bits.join(" · ")}${bits.length ? "." : ""} The full read, phase by phase.`;
  if (projected) return `${end(`${name}${projected}${lead ? `;${lead.replace(/^ —/, "")}` : ""}`)} ${bits.join(" · ")}${bits.length ? "." : ""} The full read, phase by phase.`;
  return `${end(`${name}${unconfirmed}${unconfirmed && lead ? `;${lead.replace(/^ —/, "")}` : lead}`)} ${bits.join(" · ")}${bits.length ? "." : ""} The full read, phase by phase.`;
}
