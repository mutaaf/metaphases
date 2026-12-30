// 0158 bounce 2 (CIEN): the pre-report snapshot (0035, `EST(day)`) is a per-colo cache entry, written only where
// someone read the day before the print. This site is quiet, so most colos have none: CIEN's Dec 10 report read
// $2.13 → $1.89 (the feed's snapshot, a miss) at EWR and Nasdaq's $1.76 (pending) at DFW, two bars for one report,
// and no rule that only one colo can see can make them agree. `data/est-snapshots.json` is the copy every colo reads
// the same way (0148's lesson: the bundle is the one store all colos share). `scripts/snap-estimates.ts` writes it
// from production's calendar before each print; the worker reads it first, and a colo's own cache only fills the gaps.
import type { EarningsEvent } from "./types";
import type { EstSnapshot, EstEntry } from "./compare";

export interface EstSnapshotsFile {
  _readme?: string;
  /** 0164: the NY day `npm run snap:est` last wrote the file, so `/api/health` can tell a quiet week from a missed run. */
  harvested?: string;
  /** The day whose `EST` key holds the estimate (a company-dated row's feed day, `sd`, else its own) → symbol → the
   *  feed's estimates as they stood before the print. */
  days: Record<string, EstSnapshot>;
}

/** Kept a season and a half (the sheet's history and Retrace read the bar this far back); the file is bundled. */
export const EST_SNAPSHOT_KEEP_DAYS = 120;
/** A colo's recorded snapshot of a reported row (`pr: "s"`) is taken into the file this many days back at most. */
export const EST_HARVEST_DAYS = 14;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);

/** The committed snapshot of `day` over this colo's own: the file wins wherever it has an entry, so every colo grades
 *  a report against the same bar. */
export function withBundledSnap(cached: EstSnapshot, file: EstSnapshotsFile | null | undefined, day: string): EstSnapshot {
  const b = file?.days?.[day];
  if (!b) return cached;
  const out = { ...cached };
  // Review: a committed entry missing a figure the colo's own has (the feed dropped `rE` for a read) would fail
  // `snapIsBar` and push every colo to Nasdaq's estimate; the colo's complete one stays.
  for (const [s, v] of Object.entries(b)) {
    // 0243 review: a hand-read third-party seed (`src`) is a labelled pre-print figure, never an unlabelled post-print bar.
    if (v.src) continue;
    const o = cached[s];
    if (o && ((o.eE != null && v.eE == null) || (o.rE != null && v.rE == null))) continue;
    out[s] = v;
  }
  return out;
}

/**
 * What a read of production's calendar adds to the file. Before the print (an unreported row on a day after today) the
 * feed's current estimate is the bar, and a newer read replaces an older one. Nothing is taken from report day's
 * unreported rows: a morning release may be out before the feed posts its actual, and the feed can revise its estimate
 * by then (BIRK, Dec 10). A reported row whose bar is a colo's snapshot
 * (`pr: "s"`) from the last EST_HARVEST_DAYS is added when the file has none, so a colo that did record it shares it.
 * Never a Nasdaq estimate (`pr: "n"`), a Nasdaq-filled row (`ns`), a non-dollar row filled in dollars (`ec`), or a
 * reported row graded on the feed's current (maybe revised) estimate. Returns the keys it wrote.
 */
export function harvestSnapshots(file: EstSnapshotsFile, events: EarningsEvent[], today: string): string[] {
  const wrote: string[] = [];
  for (const e of events) {
    // 0243: a row whose estimate is a dated seed (`ez`) from this file is the file's own entry read back, not the feed's.
    if (e.ns || e.ec || e.ez || (e.eE == null && e.rE == null)) continue;
    const day = e.sd ?? e.d;
    const reported = e.eA != null || e.rA != null;
    const have = file.days[day]?.[e.s];
    // Review: a read missing a figure never wipes the stored one.
    const entry: EstEntry = { eE: num(e.eE) ? e.eE! : have?.eE ?? null, rE: num(e.rE) ? e.rE! : have?.rE ?? null };
    let take = false;
    // Review: both the row's day and its feed day ahead. A company-dated row reporting today from a later feed day
    // (`d` today, `sd` tomorrow) may be out with the feed's estimate already revised.
    if (!reported && day > today && e.d > today) take = !have || have.eE !== entry.eE || have.rE !== entry.rE;
    else if (reported && e.pr === "s" && day <= today && day >= addDays(today, -EST_HARVEST_DAYS)) take = !have;
    if (!take) continue;
    // 0243: a newer pre-print read replacing a dated seed is dated too, so a bare company-dated row can still use it.
    if (!reported && have?.at) entry.at = today;
    (file.days[day] ??= {})[e.s] = entry;
    wrote.push(`${day} ${e.s}`);
  }
  return wrote;
}

/** Drops days older than EST_SNAPSHOT_KEEP_DAYS. */
export function pruneSnapshots(file: EstSnapshotsFile, today: string): void {
  const edge = addDays(today, -EST_SNAPSHOT_KEEP_DAYS);
  for (const d of Object.keys(file.days)) if (d < edge) delete file.days[d];
}

/** 0164: a missed refresh shows in `/api/health` after this many trading days (LULU and GME split by colo for three
 *  days because nothing said the file had stopped growing after #318). */
export const EST_SNAPSHOT_STALE_TRADING_DAYS = 2;

/** 0164: how current the committed bars are on `today`: the day `snap:est` last wrote the file (`harvested`), else
 *  the newest day up to today with an entry. Not the newer of the two: a run harvests bars up to three weeks ahead,
 *  and those days arriving would keep a file nobody refreshes looking fresh (review). Null when neither. */
export function snapshotsAsOf(file: EstSnapshotsFile | null | undefined, today: string): string | null {
  const h = file?.harvested;
  if (typeof h === "string" && ISO.test(h) && h <= today) return h;
  let best: string | null = null;
  for (const d of Object.keys(file?.days ?? {})) if (ISO.test(d) && d <= today && (!best || d > best)) best = d;
  return best;
}

export function validateEstSnapshots(file: EstSnapshotsFile): string[] {
  const errs: string[] = [];
  if (!file || typeof file.days !== "object" || Array.isArray(file.days)) return ["days must be an object"];
  if (file.harvested !== undefined && (typeof file.harvested !== "string" || !ISO.test(file.harvested))) errs.push("harvested: not a YYYY-MM-DD day");
  for (const [d, m] of Object.entries(file.days)) {
    if (!ISO.test(d)) errs.push(`${d}: not a YYYY-MM-DD day`);
    if (!m || typeof m !== "object" || Array.isArray(m)) { errs.push(`${d}: must map symbols to estimates`); continue; }
    for (const [s, v] of Object.entries(m)) {
      if (!/^[A-Z0-9.\-]{1,12}$/.test(s)) errs.push(`${d} ${s}: not a symbol`);
      if (!v || (v.eE !== null && !num(v.eE)) || (v.rE !== null && !num(v.rE))) errs.push(`${d} ${s}: eE and rE must be numbers or null`);
      else if (v.eE === null && v.rE === null) errs.push(`${d} ${s}: an entry with no estimate`);
      // 0243: a seed's `at` is the day the consensus was read, before the report; `src` says where.
      else if (v.at !== undefined && (typeof v.at !== "string" || !ISO.test(v.at) || v.at > d)) errs.push(`${d} ${s}: at must be a YYYY-MM-DD day on or before the report`);
      else if (v.src !== undefined && (typeof v.src !== "string" || !v.src.trim())) errs.push(`${d} ${s}: src must say where the figure was read`);
    }
  }
  return errs;
}

/**
 * 0164 bounce 1: the committed bar of a report, from the feed's day (`sd`, where the calendar's own snapshot step records
 * it) or, failing that, the company's day (`d`). `snap:est` reads production's API, which never shows `sd`, so it files a
 * company-dated row's bar under the company's day (LULU and GME, Dec 8), while the worker looked only under the feed's
 * (LULU Dec 9, GME Dec 7): a cold colo graded Nasdaq's pair, a warm one its own snapshot. Undefined when the file has none.
 */
export function committedBar(file: EstSnapshotsFile | null | undefined, s: string, d: string, sd?: string, ok: (b: { eE: number | null; rE: number | null }) => boolean = () => true): { eE: number | null; rE: number | null } | undefined {
  // Review: an entry the caller can't use (a thin one `snapIsBar` refuses) doesn't hide a usable one on the other day.
  return [sd, d].map((x) => (x ? file?.days?.[x]?.[s] : undefined)).find((b) => b && !b.src && ok(b));
}

/**
 * 0243 (GS, Jan 19): a company-dated report the feed has no row for (Finnhub skips Goldman's Q4; its next GS row is
 * April's) and whose only live estimate source, Nasdaq's day calendar, isn't answering from Cloudflare, would show "—"
 * for the bar. A dated entry in this file (`at`: the day the consensus was read, by `snap:est` or by hand with `src`)
 * is its estimate going in, always labelled with that day (`estFrom: "seed"`, `estAsOf`), never as a live read. Only
 * an entry for the report's own day, read on or before it and at most SEED_MAX_AGE_DAYS earlier. Undefined when none.
 */
export const SEED_MAX_AGE_DAYS = 45;
const dayGap = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
export function seededEstimate(file: EstSnapshotsFile | null | undefined, s: string, day: string, today: string): { eE: number | null; rE: number | null; at: string } | undefined {
  const v = file?.days?.[day]?.[s];
  if (!v || typeof v.at !== "string" || !ISO.test(v.at) || v.at > day || v.at > today || dayGap(v.at, day) > SEED_MAX_AGE_DAYS) return undefined;
  const eE = num(v.eE) ? v.eE : null, rE = num(v.rE) ? v.rE : null;
  return eE == null && rE == null ? undefined : { eE, rE, at: v.at };
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 30" for a YYYY-MM-DD day. */
export const seedDay = (at: string): string => `${MON[Number(at.slice(5, 7)) - 1]} ${Number(at.slice(8, 10))}`;
/** 0243: the sheet's note under a seeded estimate. */
export const seedNote = (at: string, unreached: boolean): string =>
  `Consensus as of ${seedDay(at)}, a figure we recorded then, not a live read: our data feed has no estimate for this report, and Nasdaq's calendar, where we read the live consensus, ${unreached ? "isn't answering" : "doesn't list it yet"}. A live figure replaces it as soon as one comes in.`;

interface SeedRow { s: string; d: string; sd?: string; o?: string; eE: number | null; rE: number | null; eA: number | null; rA: number | null; ec?: string; ez?: string }
/**
 * 0243: the calendar's side of `seededEstimate`. A company-dated row still bare after the sheet document (no figures,
 * no estimate) takes the dated entry for its day, in dollars only, marked `ez` with the day it was read, so the row and
 * the sheet show one number and nobody takes it for a live read. Rows with any estimate are left alone.
 */
export function fillFromSeeds<T extends SeedRow>(rows: T[], file: EstSnapshotsFile | null | undefined, today: string, curOf: (s: string) => string = () => "USD"): T[] {
  return rows.map((e) => {
    if (!e.o || e.eA != null || e.rA != null || e.eE != null || e.rE != null || e.ec || curOf(e.s) !== "USD") return e;
    const seed = seededEstimate(file, e.s, e.d, today);
    return seed ? { ...e, eE: seed.eE, rE: seed.rE, ez: seed.at } : e;
  });
}
