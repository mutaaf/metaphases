// Metaphases API — a thin, cached layer over free data sources. Served at mutaafaziz.com/metaphases/
// (Worker route mutaafaziz.com/metaphases*); every path below is relative to BASE.
//   /api/calendar?from&to   earnings events (Finnhub), filtered to tracked + large reporters
//   /api/ticker/:symbol     the deep sheet: Compass grade, setup grade, reaction history, street view
//   /api/macro              macro event strip (FRED release calendar + FOMC) and the Market Mood index
// Every route is "graceful in failure" (Compass UX principle #2/#3): partial data + warnings, never a blank 500.
import { blankRepeatedPairs } from "../shared/repeatedPairs";
import { profileCap } from "../shared/marketCap";
import universe from "../data/universe.json";
import etfHoldings from "../data/etf_holdings.json";
import { healthData } from "../shared/dataFreshness";
import { nasdaqProbeSymbol, noteSheetRead, readFailure, sheetReadsSource, type SheetRead } from "../shared/nasdaqHealth";
import { BREAKER_COOLDOWN_MS, BreakerOpen, NQ_BREAKER, breakerState, guarded } from "../shared/nasdaqBreaker";
import type { CalendarResponse, EarningsEvent, MacroResponse, Session, TickerResponse, Reaction, MoodComponent, MacroEvent } from "../shared/types";
import { compassGrade, setupGrade, rsi, sma } from "../shared/grades";
import { FOMC, HOLIDAYS } from "../shared/market";
import { parseRecapQuery, recapImageKey } from "../shared/kidsWeek";
import { KID_COMPANIES, KID_BY_SYMBOL, LEVELS } from "../shared/kids";
import { buildWhyInput, groupFor, whyMoved, type DailySeries, type WhyRange } from "../shared/kidsWhy";
import channel from "../packs/channel.json" with { type: "json" };
import guestNova from "../packs/guest-coach-nova/pack.json" with { type: "json" };
import { storyKidsRecapSvg, storyKidsSvg, storyMacroSvg, storyMoodSvg, storyRecapSvg, storyTickerSvg } from "../shared/story";
import { biggestReported, isRecapDay, parseRecapSymbols, recapRows, recapSnapshot, recapWeek } from "../shared/weekRecap";
import { moodPlain, whatTheyDo, whenPlain } from "../shared/plain";
import { handleAi } from "./ai";
import { handleSupport, type KvLike } from "./support";
import { actualCurrency, actualsSplit, revenueActualOff, epsIn, estimateCurrency, isUsd, readEstimate, readEstimateOffBasis, reportingCurrency, tagActualCurrency } from "../shared/currency";
import { currencyBreak, dropsPb, sanitizeMetric, withoutOff } from "../shared/currencyBreak";
import { companyCurrencyPairs, periodEnd, rateOn } from "../shared/adrPairs";
import { ADS_SHARES, adsMemoEntry, adsMemoKey, fromAdsMemo, mergeAdsMemo, onAdsBasis, restoreAdsReports, type AdsMemo } from "../shared/adsBasis";
import { isProjected, isUnconfirmed, listedSameDay } from "../shared/projected";
import { buildIcs, cardSvg, quartersFrom, shapeChart, nyDate, type IcsItem } from "../shared/depth";
import { closedDayReport, contestedSession, isContested, pastSession, projectedSession, reactionMove, sessionHabit, typicalMove, usualSession } from "../shared/reaction";
import { applyPreReport, calendarFeedActual, feedActualsSplit, snapIsBar, epsVerdict, epsJudged, fillMovedFigures, isReit, judgeReaction, matchQuarters, moveEstimatesDisagree, nasdaqHistoryOffBasis, reitEstimateOffBasis, sameActual, nasdaqDayActuals, nasdaqDayEps, needsEpsBasis, periodKey, pickConsensus, sameEpsUnit, type EstSnapshot } from "../shared/compare";
import { shareEps, yahooSymbol } from "../shared/shareClass";
import overridesFile from "../data/date-overrides.json" with { type: "json" };
import fiscalFile from "../data/fiscal-changes.json" with { type: "json" };
import { activeChange, cycleShift, fiscalNote, listedDrop, offCycle, withoutListed, type FiscalChanges } from "../shared/fiscalChange";
import settledFile from "../data/settled-sessions.json" with { type: "json" };
import { applyFiledHabit, applySettledEvents, applySettledRows, filedHabitBefore, settledHabit, settledHour, type SettledSessions } from "../shared/settledSessions";
import figuresFile from "../data/settled-figures.json" with { type: "json" };
import basisFile from "../data/eps-basis.json" with { type: "json" };
import { BASIS_LABEL, estimateBasis, readBasis, type EpsBasisList } from "../shared/epsBasis";
import { applySettledFigures, printedOf, settledDollarPair, settledEps, settledRow, unvouchedFeedFigures, type PrintedEps, type SettledFigure, type SettledFigures } from "../shared/settledFigures";
import { admitUntracked, capsGrow, capUsd, foldCaps, mergeCapDocs, nasdaqDayCaps, type CapDoc, type NqCaps } from "../shared/untrackedGate";
import { mergeShare, NQW_STALE_MS, shareBudgetLeft, shareDocOk, sharedDays, shareGrows, staleDays, type NqShareDay, type NqShareDoc } from "../shared/nqShare";
import { activeOverrides, applyToEvents, applyToRows, bareCompanyDated, carryEstimates, closedDay, fillFromSheets, flagClosed, hasOpenOverrideRow, nasdaqEstimateFor, newestEstimates, overrideSession, rememberedNasdaqEstimate, sheetEstimateKnown, sheetEstimateOf, SHEET_ESTIMATE_KEEP_DAYS, withSheetEstimate, type DateOverrides, type SheetEstimates } from "../shared/dateOverrides";
import { dayShareText } from "../shared/dayShare";
import { parseWatchShare, WATCH_SHARE_LOOKUP, watchShareText, type ShareNext } from "../shared/watchShare";
import { dayCardData, dayCardInRange, dayCardSvg, dayLabel, isRealDay, SHARE_DAY } from "../shared/dayCard";
import { unconfirmedRow } from "../shared/closedRows";
import { periodEndOf, periodWords } from "../shared/quarterLabel";
import { alreadyReported, daysApart, isDated, lookbackDays, LOOKBACK_DAYS, tickerShareTitle, tradingDaysSince, nqDate, passedQuarter, SAME_REPORT_AFTER, skippedQuarter, undatedQuarter, filedCadence, unlistedQuarter, filedQuarterly, FILED_FRESH_DAYS } from "../shared/pending";
import { beatRecord, estWord, JUST_DAYS, pendingLine, reportedCard, reportedLine, recordLine, reportOutcome, sessionPassed, surprisePct, tickerShareDesc, type DayRow, type Outcome } from "../shared/reported";
import { holdUnchecked, settleContested, shownSession } from "../shared/contestedTime";
import { applyLeads, leadFor, unsettledFor, LEAD_MEMO_DAYS, nasdaqSessionLeads, noteLead, type SessionLeads } from "../shared/sessionLead";
import { applyMemos, contestsIn, dayStanding, memoCross, noteContests, windowCovered, XMEMO_DAYS, type XMemos } from "../shared/contestMemo";
import { leadIns, leadRows, leadsNasdaq } from "../shared/leadDay";
import { buildIndex, companyDayFill, crossCheck, crossOne, keepNasdaq, nasdaqDaySessions, withDay, windowDays, windowEnd, XCHECK_REACH, type Cross, type NqDay, type NqWindow } from "../shared/crossCheck";
import { aliasMap, commitSupp, dropUnscaled, fetchedAt, homeListing, mergeShared, mergeSupplement, refreshEntry, staleSymbols, supplementSymbols, suppReach, suppRows, unfetched, SUPP_AHEAD, SUPP_BACK, SUPP_LOCK_S, type SuppDoc, type Universe } from "../shared/calendarSupplement";
import { secureHtml } from "../shared/csp";
import { markUnreadFigures, unreadKey } from "../shared/figuresUnread";
import { FIGURES_CHECK_MAX, needsFiguresCheck, needsPastCheck, nqPeriodEnd, nqReports, phantomReport, reportDayRow, settleFiguresRow, settlePastRow, PAST_LOOKBACK_DAYS, type NqReport } from "../shared/pastRows";
import { oneReportOneRow, SAME_REPORT_DAYS } from "../shared/oneRow";
import { INSIGHTS_TAG, isKidsPath } from "../shared/insights";
import { borrowHistory, CALENDAR_NEXT, isDegraded, sheetTtl, staleUsable, standIn, SHEET_DEGRADED_TTL, SHEET_STALE_TTL, SHEET_TTL, type StaleSheet } from "../shared/sheetCache";
import { feedGoneDays, goneWarning, isGoneWarning, mustHaveRows } from "../shared/feedHorizon";
import { nasdaqFillRows, nasdaqListsDay } from "../shared/nasdaqFill";
import { FEED_ACTUAL_MAX, feedListTtl, feedQuarterFor, knownDollars, profileUsd, wantsFeedActual, withFeedActual } from "../shared/feedActual";
import settledDaysFile from "../data/settled-days.json" with { type: "json" };
import reportDatesFile from "../data/report-dates.json" with { type: "json" };
import { dateQuarters, feedNewestOn, filedAnchor, recordHabitBefore, settledAnchor, staleFeedDays, undatedPair, type ReportDatesFile } from "../shared/pastDates";
import sameQuarterFile from "../data/same-quarter.json" with { type: "json" };
import { earlyProjection, earlyRow, fileCurrent, nextPeriod, sameQuarterOf, withoutEarly, type SameQuarterFile } from "../shared/sameQuarter";
import estSnapshotsFile from "../data/est-snapshots.json" with { type: "json" };
import { committedBar, fillFromSeeds, seededEstimate, seedDay, withBundledSnap, type EstSnapshotsFile } from "../shared/estSnapshots";
import { settledDayPair, settledDayRows, settledPulls, SETTLED_FINAL_AGE_DAYS, type SettledDaysFile } from "../shared/settledDays";
import { rsiLine, trendLine } from "../shared/trend";
import { macroKnownThrough } from "../shared/macroGap";
import delistedFile from "../data/delisted.json" with { type: "json" };
import { delistedName, goneRow, goneTitle, settleSheet, withoutGone, type DelistedFile } from "../shared/delisted";
import { cmp, fmtDay, nyNow } from "../shared/clock";
import { siteCardPng } from "./ogFallback";

interface Env {
  FINNHUB_API_KEY: string;
  FRED_API_KEY: string;
  ASSETS: Fetcher;
  AI?: { run(model: string, input: unknown, opts?: unknown): Promise<unknown> };
  CF_VERSION?: { id: string; tag?: string; timestamp?: string };
  /** Moon Club support inbox (KV, 180-day TTL). */
  SUPPORT?: KvLike;
}

const BASE = "/metaphases";
const SITE = "https://mutaafaziz.com";
const U = universe as Record<string, { n: string; mc: number; px?: number; mcAt?: string; c?: string; ec?: string; sec?: string }>;
const FH = "https://finnhub.io/api/v1";
/** Company-announced dates that beat Finnhub's projection (0013). */
const OVERRIDES = overridesFile as unknown as DateOverrides;
/** 0163: fiscal-year changes a filing states; their projected feed rows are left out. */
const FISCAL = fiscalFile as unknown as FiscalChanges;
/** 0127: past sessions settled from the company's 8-K; never expire. */
const SETTLED = settledFile as unknown as SettledSessions;
/** 0139: report EPS settled from the company's own release. */
const FIGURES = figuresFile as unknown as SettledFigures;
/** 0194 review: feed rows a settled reported (GAAP) figure with no bar replaced: The Read never compares them with the next bar. */
const OFF_BASIS_FEED = new WeakSet<object>();
/** 0195: feed rows for a quarter the company prints no figure for (`unprinted` in `data/settled-figures.json`) → its reason. */
const UNPRINTED_FEED = new WeakMap<object, string>();
/** 0148 bounce 1: settled past days, the same on every colo (read at call time: tests swap the rows in). */
const SETTLED_DAYS = settledDaysFile as unknown as SettledDaysFile;
/** 0224: symbols that stopped trading or were renamed (EDGAR, `npm run settle:delisted`). */
const DELISTED = delistedFile as unknown as DelistedFile;
const REPORT_DATES = reportDatesFile as unknown as ReportDatesFile;
/** 0219: the session a company's committed record (results 8-Ks, our settled days) settles for a report, when it agrees. */
const recordHabit = (today: string) => (sym: string, date: string) => recordHabitBefore(sym, { settled: SETTLED, days: SETTLED_DAYS, filed: REPORT_DATES }, date, today);
/** 0185: the day each company reported the same quarter last year (`npm run sameq`), for rows the calendar can't check live. */
const SAME_Q = sameQuarterFile as unknown as SameQuarterFile;
/** 0149: estimates on another basis from the company's headline EPS (`data/eps-basis.json`). */
const EPS_BASIS = basisFile as unknown as EpsBasisList;
/** Company dates (0013), then the sessions the company's filings settled (0127), on Finnhub `symbol=` rows. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const companyRows = (symbol: string, rows: any[], today: string): any[] => applySettledRows(symbol, applyToRows(symbol, rows, OVERRIDES, today), SETTLED, today);
const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", Accept: "application/json" };

// ── tiny cache helper on the edge Cache API (free, per-colo) ─────────────
async function cached<T>(key: string, ttl: number, ctx: ExecutionContext, fn: () => Promise<T>): Promise<T> {
  const cache = caches.default;
  const req = new Request(`https://cache.metaphases.internal/${encodeURIComponent(key)}`);
  const hit = await cache.match(req);
  if (hit) return (await hit.json()) as T;
  const val = await fn();
  ctx.waitUntil(cache.put(req, new Response(JSON.stringify(val), { headers: { "Cache-Control": `public, max-age=${ttl}`, "Content-Type": "application/json" } })));
  return val;
}

async function getJson<T = any>(url: string, headers: Record<string, string> = {}, timeoutMs?: number): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers, cf: { cacheTtl: 60 }, ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) } as RequestInit);
    if (r.status === 429 && attempt < 3) { await new Promise((ok) => setTimeout(ok, 700 * (attempt + 1))); continue; }
    if (!r.ok) throw new Error(`${new URL(url).hostname} ${r.status}`);
    return (await r.json()) as T;
  }
}

/** Run async jobs with bounded concurrency (Finnhub's free tier dislikes bursts). */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k] = { status: "fulfilled", value: await fn(items[k]) }; } catch (reason) { out[k] = { status: "rejected", reason }; }
    }
  }));
  return out;
}

/**
 * 0233: every Nasdaq call goes through one circuit breaker in this isolate's memory: after 3 5xx answers in a minute,
 * calls are skipped for a minute (failing with Nasdaq's last error, so callers take their usual fallback), then one probes.
 */
const nqCall = <T>(fn: () => Promise<T>, opts?: { bypass?: boolean }) => guarded(NQ_BREAKER, Date.now, fn, opts);
/**
 * Review of #458: a history or moved-day read the breaker skipped is remembered as failed only until the next probe
 * (60 s), not 15 minutes. The window days' NQX_FAIL keeps 15 minutes: it also sets how long those days are cached (0110).
 */
const nqFailTtl = (err: unknown) => (err instanceof BreakerOpen ? BREAKER_COOLDOWN_MS / 1000 : 900);

const json = (data: unknown, maxAge = 300) =>
  new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${maxAge}`, "Access-Control-Allow-Origin": "*" } });

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
/** 0246: New York's wall clock as a Date's local fields, by arithmetic: the first Intl call loads ICU (12–16 ms in Node, over the free CPU budget). */
const todayNY = () => nyNow();

// ── /api/calendar ───────────────────────────────────────────────────────

const CAL = (key: string) => new Request(`https://cache.metaphases.internal/${encodeURIComponent(key)}`);
/** How long a day's list stays fresh: settled history 6 h, the next two weeks 30 min, far-ahead dates 6 h (they rarely move). */
// 0217: today's day is kept 15 minutes, not 30, so a report-day figure the feed posts isn't hidden behind an older copy.
const calTtl = (day: string, today: string) => (day < addDays(today, -3) || day > addDays(today, 14) ? 21600 : day === today ? 900 : 1800);
/** Finnhub returns at most ~1500 rows per call; a range at or past this is treated as truncated and re-fetched day by day. */
const RANGE_CAP = 1400;

/** Home listings (7203.T) → the tracked US symbol (TM), from the universe's logo names (0024). */
const ALIAS = aliasMap(U as Universe);
/** Tracked names the range feed is known to drop; their `symbol=` rows fill the gap (0024). */
const SUPP_SYMBOLS = supplementSymbols(U as Universe);

/**
 * The feed's rows as calendar events. 0110: an untracked company is admitted by Nasdaq's dollar market cap when a
 * loaded Nasdaq day lists it (`caps`), else by revenue as before; a company-dated one (override) always.
 */
function toEvents(rows: any[], caps: NqCaps = {}, today = iso(todayNY())): EarningsEvent[] {
  const out: EarningsEvent[] = [];
  const ov = activeOverrides(OVERRIDES, today);
  const native = new Set<string>((rows ?? []).map((e) => e.symbol));
  for (const e of rows ?? []) {
    const alias = ALIAS[e.symbol];
    if (alias && native.has(alias)) continue; // the US row wins over its home listing
    const sym = alias ?? e.symbol;
    const tracked = sym in U;
    if (!tracked && !admitUntracked(Math.max(e.revenueEstimate ?? 0, e.revenueActual ?? 0), capUsd(caps, sym), sym in ov)) continue;
    if (!tracked && /[.\-]/.test(sym)) continue; // skip foreign share classes without logos
    out.push({ s: sym, d: e.date, h: (e.hour || "") as Session, q: e.quarter, y: e.year, eE: shareEps(sym, e.epsEstimate), eA: shareEps(sym, e.epsActual), rE: e.revenueEstimate, rA: e.revenueActual, t: tracked ? 1 : 0 });
  }
  return out;
}

// ── 0024: the per-symbol supplement ─────────────────────────────────────
const SUPP_KEY = CAL("cal:supp:v2"); // v2: v1 cached empty rows for ADRs answered under their home label
const SUPP_LOCK = CAL("cal:supp:lock:v1");

async function readSupp(): Promise<SuppDoc> {
  try { const hit = await caches.default.match(SUPP_KEY); return hit ? dropUnscaled((await hit.json()) as SuppDoc) : {}; } catch { return {}; }
}

// ── 0111: one supplement every colo reads ──
// The document above is per colo (caches.default). Reads land on different colos (CMH, YYZ), and a cold one refills
// it four symbols a minute, so for ~15 minutes it served ranges without the rows only the supplement has (BNS, TD):
// the same range gave different rows read to read. A copy in KV (the 0083 pattern) seeds a cold colo in one read.
const SUPP_KV = "supp:v1";
const SUPP_KV_TTL = 7 * 86400;
/** A colo whose copy is incomplete reads KV at most once per this many seconds (the marker sits in its own cache), and
 *  backs off to SUPP_KV_IDLE_S once KV has nothing it lacks (a symbol whose `symbol=` call keeps failing). */
const SUPP_KV_SEEN = CAL("supp:kv:seen:v1");
const SUPP_KV_READ_S = 60;
const SUPP_KV_IDLE_S = 900;
/** Beyond growing KV's symbol set, a colo pushes newer entries only when KV's newest fetch is this old: a condition
 *  every colo reads off the shared copy itself, so the whole account writes a few times a day, not per colo. */
const SUPP_KV_STALE_MS = 6 * 3600_000;
/** A colo with nothing to refresh offers its copy to KV at most this often (one KV read each time). */
const SUPP_KV_CHK = CAL("supp:kv:chk:v1");
const SUPP_KV_CHECK_S = 600;
/** KV's free tier (1,000 writes a day) is shared with the support inbox and the 0083/0104 memos. */
const SUPP_KV_WRITES_PER_DAY = 24; // a one-time fill of an empty copy takes ~18 (four symbols a minute)
const keepListed = (d: SuppDoc): SuppDoc => { const k = new Set(SUPP_SYMBOLS); return Object.fromEntries(Object.entries(d).filter(([s]) => k.has(s))); };
async function readSuppKv(env: Env): Promise<SuppDoc | null> {
  if (!env.SUPPORT) return null;
  try {
    const v = await env.SUPPORT.get(SUPP_KV, { cacheTtl: 60 });
    const d = v ? JSON.parse(v) : null;
    return d && typeof d === "object" && !Array.isArray(d) ? keepListed(dropUnscaled(d as SuppDoc)) : null;
  } catch { return null; }
}
const writeSuppLocal = (d: SuppDoc) => caches.default.put(SUPP_KEY, new Response(JSON.stringify(d), { headers: { "Cache-Control": "public, max-age=604800", "Content-Type": "application/json" } }));

/** This colo's supplement, completed from the shared copy when it is missing symbols (never any upstream call). */
async function readSuppShared(env: Env, ctx: ExecutionContext, today: string): Promise<SuppDoc> {
  const local = await readSupp();
  if (!env.SUPPORT || !unfetched(local, SUPP_SYMBOLS)) return local;
  if (await readJson<number>(SUPP_KV_SEEN)) return local;
  const shared = await readSuppKv(env);
  const adds = !!shared && Object.keys(shared).some((s) => !local[s] || fetchedAt(shared[s]) > fetchedAt(local[s]));
  // Back off only when KV holds exactly this colo's symbols and nothing newer (a name whose `symbol=` call keeps failing).
  // An empty or still-filling copy (right after a deploy, every colo cold) is read again in a minute (0111 bounce).
  const idle = !!shared && !adds && unfetched(shared, SUPP_SYMBOLS) <= unfetched(local, SUPP_SYMBOLS);
  ctx.waitUntil(putJson(SUPP_KV_SEEN, 1, idle ? SUPP_KV_IDLE_S : SUPP_KV_READ_S));
  if (!shared || !adds) return local;
  const merged = keepListed(mergeShared(today, local, shared));
  // Read-merge-write (0047), so a concurrent refresh on this colo keeps its entries.
  ctx.waitUntil(readSupp().then((latest) => writeSuppLocal(keepListed(mergeShared(today, merged, latest)))).catch(() => {}));
  return merged;
}

/** Push this colo's entries to the shared copy: whenever it adds symbols KV lacks, else only once KV's newest fetch is stale. */
function shareSupp(env: Env, ctx: ExecutionContext, doc: SuppDoc, today: string): void {
  const kv = env.SUPPORT;
  if (!kv) return;
  ctx.waitUntil((async () => {
    const countKey = CAL(`supp:kv:n:v1:${today}`);
    const n = (await readJson<number>(countKey)) ?? 0;
    if (n >= SUPP_KV_WRITES_PER_DAY) return;
    const raw = await kv.get(SUPP_KV).catch(() => undefined);
    if (raw === undefined) return; // a failed read never overwrites other colos' entries
    let latest: SuppDoc = {};
    try { latest = raw ? keepListed(dropUnscaled(JSON.parse(raw) as SuppDoc)) : {}; } catch { latest = {}; } // corrupt: rewrite it
    const merged = keepListed(mergeShared(today, latest, doc));
    const grows = Object.keys(merged).some((s) => !latest[s]);
    const newest = Math.max(0, ...Object.values(latest).map(fetchedAt));
    const newer = Object.keys(merged).some((s) => latest[s] && fetchedAt(merged[s]) > fetchedAt(latest[s]));
    if (!grows && !(newer && Date.now() - newest > SUPP_KV_STALE_MS)) return;
    try { await kv.put(SUPP_KV, JSON.stringify(merged), { expirationTtl: SUPP_KV_TTL }); } catch { return; }
    await putJson(countKey, n + 1, 86400);
  })().catch(() => {}));
}

async function supplement(env: Env, ctx: ExecutionContext, today: string, refresh: boolean): Promise<SuppDoc> {
  const doc = await readSuppShared(env, ctx, today);
  let due = refresh ? staleSymbols(doc, SUPP_SYMBOLS, Date.now()) : [];
  const nothingDue = refresh && !due.length;
  if (due.length) {
    try {
      if (await caches.default.match(SUPP_LOCK)) due = [];
      else await caches.default.put(SUPP_LOCK, new Response("1", { headers: { "Cache-Control": `public, max-age=${SUPP_LOCK_S}` } }));
    } catch { due = []; }
  }
  if (!due.length) {
    // 0111: a warm colo with nothing due may hold symbols the shared copy lacks (it filled before KV existed, or KV
    // expired): offer them at most every SUPP_KV_CHECK_S. shareSupp writes only if KV grows or is stale.
    if (nothingDue && env.SUPPORT && !(await readJson<number>(SUPP_KV_CHK))) {
      ctx.waitUntil(putJson(SUPP_KV_CHK, 1, SUPP_KV_CHECK_S));
      shareSupp(env, ctx, doc, today);
    }
    return doc;
  }
  const from = addDays(today, -SUPP_BACK), to = addDays(today, SUPP_AHEAD);
  const got = await pool(due, 2, async (s) => suppRows(s, (await getJson<{ earningsCalendar: any[] }>(`${FH}/calendar/earnings?symbol=${encodeURIComponent(s)}&from=${from}&to=${to}&token=${env.FINNHUB_API_KEY}`)).earningsCalendar, homeListing(U as Universe, s)));
  const updates: SuppDoc = {};
  got.forEach((r, i) => { if (r.status === "fulfilled") updates[due[i]] = refreshEntry(doc[due[i]], r.value, today, Date.now()); });
  if (!Object.keys(updates).length) return doc;
  // Read-merge-write (0047): never overwrite another refresh's progress with this request's older copy.
  const done = commitSupp({ read: readSupp, write: writeSuppLocal }, doc, updates, SUPP_SYMBOLS);
  ctx.waitUntil(done.catch(() => {}));
  const next = { ...doc, ...updates };
  shareSupp(env, ctx, next, today); // 0111
  return next;
}

/** One day's processed events. v3 (0058): judged rows carry Nasdaq's actual (`nA`), so settled days re-read it. The last-good copy moves too, or a fallback would serve the old mixed pairs. */
const CAL_DAY = (day: string) => CAL(`cal:v3:${day}`);

async function putDay(day: string, events: EarningsEvent[], today: string, ctx: ExecutionContext, ttl = calTtl(day, today)) {
  const body = JSON.stringify(events);
  const quiet = !events.length && mustHaveRows(day, today);
  ctx.waitUntil(Promise.all([
    caches.default.put(CAL_DAY(day), new Response(body, { headers: { "Cache-Control": `public, max-age=${ttl}`, "Content-Type": "application/json", ...(quiet ? { [QUIET_HEADER]: "1" } : {}) } })),
    // 0133: an empty finished day is never a last good copy: it would replace the rows a failure falls back to.
    quiet ? null : caches.default.put(CAL(`cal:stale:v3:${day}`), new Response(body, { headers: { "Cache-Control": `public, max-age=${staleTtl(day, today)}` } })),
  ]));
}
/** 0133: an empty finished trading day written only after a second read agreed (see `calendarWeek`). An empty entry
 *  without it (an older build's) is not trusted. */
const QUIET_HEADER = "X-Quiet-Confirmed";
/** 0133: at most this many confirming day calls per week read; past it the day says "Couldn't load" and the client retries. */
const QUIET_CONFIRM_MAX = 2;
/** 0133: a day served from its last good copy because the feed's answer came back empty is re-checked this soon. */
const CAL_TTL_RECHECK = 1800;
/** The day's last good copy (null when there is none or it can't be read). */
async function staleCopy(day: string): Promise<EarningsEvent[] | null> {
  try {
    const hit = await caches.default.match(CAL(`cal:stale:v3:${day}`));
    const rows = hit ? ((await hit.json()) as EarningsEvent[]) : null;
    return Array.isArray(rows) ? rows : null;
  } catch { return null; }
}
/** The day's last good copy if it has rows; an empty copy counts as none. */
const staleRows = async (day: string) => (await staleCopy(day)) ?? [];
/**
 * 0148 bounce 1: a settled day's committed rows (`data/settled-days.json`), else null. Read before any cache.
 * 0154: plus, from this colo's own copy of the day, the feed rows of companies whose live company date (on a day the
 * file doesn't serve yet) pulls them across days (`settledPulls`): the override moves them off this day again, so the
 * day reads the same on every colo, and the company's day still has its feed row (0085). Cache only, one read, and
 * only on such a day. `fresh` (the producer's re-settle, `settle=fresh`) skips the file for days not yet final.
 */
async function settledDay(day: string, fresh = false): Promise<EarningsEvent[] | null> {
  const today = iso(todayNY());
  if (fresh && day > addDays(today, -SETTLED_FINAL_AGE_DAYS)) return null;
  const rows = settledDayRows(SETTLED_DAYS, day, today);
  if (!rows) return null;
  const live = Object.fromEntries(Object.entries(activeOverrides(OVERRIDES, today)).map(([s, o]) => [s, o.date]));
  const pulls = new Set(settledPulls(SETTLED_DAYS, day, today, live));
  if (!pulls.size) return rows;
  const own = (await caches.default.match(CAL_DAY(day)).catch(() => undefined)) ?? (await caches.default.match(CAL(`cal:stale:v3:${day}`)).catch(() => undefined));
  const kept = own ? await own.json().catch(() => null) : null;
  const add = Array.isArray(kept) ? (kept as EarningsEvent[]).filter((e) => pulls.has(e.s) && e.d === day) : [];
  return add.length ? [...rows, ...add] : rows;
}
/** A day's rows as a neighbour read sees them: the committed settled copy (every colo the same), else this colo's day
 *  cache, else (with `stale`) its last good copy. Null when none answers; an unreadable copy says nothing. */
async function cachedDayRows(day: string, stale = true): Promise<EarningsEvent[] | null> {
  const settled = await settledDay(day);
  if (settled) return settled;
  const hit = (await caches.default.match(CAL_DAY(day)).catch(() => undefined)) ?? (stale ? await caches.default.match(CAL(`cal:stale:v3:${day}`)).catch(() => undefined) : undefined);
  if (!hit) return null;
  const rows = await hit.json().catch(() => null);
  return Array.isArray(rows) ? (rows as EarningsEvent[]) : null;
}
/** 0118: a finished day's rows don't change, and Finnhub drops them after about a month, so a past day's last good copy
 *  is kept for a season (re-written each time it is served after the feed dropped it); a live day's for a week. */
const STALE_PAST_TTL = 90 * 86400;
const staleTtl = (day: string, today: string) => (day < addDays(today, -3) ? STALE_PAST_TTL : 604800);
/** 0118: the feed has dropped this past day (`feedGoneDays`). Remembered in the day's own cache entry (an empty list,
 *  so neighbour reads see no rows, plus a header), so a re-read costs no upstream call and no extra cache read. */
const GONE_HEADER = "X-Feed-Gone";
class FeedGone extends Error {}
/** 0133: an empty finished day this read couldn't confirm (the week's confirming calls are spent). Not an upstream failure. */
class Unconfirmed extends Error {}
/** 0148: `nqAsked` false: the feed dropped the day but Nasdaq hasn't been asked yet (a fill put off); a re-read goes
 *  straight to the fill, with no Finnhub call. True: Nasdaq can't give the day either (re-checked within the half hour:
 *  an empty answer can be Nasdaq throttling). */
function putGone(day: string, today: string, ctx: ExecutionContext, nqAsked = true) {
  const ttl = nqAsked ? Math.min(calTtl(day, today), CAL_TTL_RECHECK) : NQFILL_WAIT_S;
  ctx.waitUntil(caches.default.put(CAL_DAY(day), new Response("[]", { headers: { "Cache-Control": `public, max-age=${ttl}`, "Content-Type": "application/json", [GONE_HEADER]: "1", ...(nqAsked ? { [NQ_GONE_HEADER]: "1" } : {}) } })).catch(() => {}));
}
/** 0148 review: how long a put-off fill's "dropped, not asked yet" mark keeps retries off Finnhub. */
const NQFILL_WAIT_S = 120;

// ── 0148: a dropped day filled from Nasdaq's per-date calendar ──────────
/** On a "dropped" verdict: Nasdaq couldn't give the day either. A verdict without it (an older build's) is re-checked. */
const NQ_GONE_HEADER = "X-Nasdaq-Gone";
/** Fresh Nasdaq fills per colo per minute (each is one call; once filled, the day is kept for a season). */
const NQFILL_PER_MIN = 2;
/** A day this colo couldn't fill yet (the minute's calls are spent, or Nasdaq failed): retryable, never "dropped". */
class FillDeferred extends Error {}
/** `budget.fills` counts this request's calls, claimed synchronously (a range's days are filled in parallel, and a cache
 *  counter read by each of them at once would let all of them through); the cache counter covers other requests on
 *  this colo (approximate: the Cache API has no atomic increment). */
async function nasdaqFill(day: string, today: string, budget: { fills?: number }): Promise<EarningsEvent[] | null> {
  if ((budget.fills ?? 0) >= NQFILL_PER_MIN) throw new FillDeferred(day);
  budget.fills = (budget.fills ?? 0) + 1;
  const minute = new Date().toISOString().slice(0, 16);
  const slot = CAL(`nqfill:n:v1:${minute}`);
  const n = (await readJson<number>(slot)) ?? 0;
  if (n >= NQFILL_PER_MIN) throw new FillDeferred(day);
  await putJson(slot, n + 1, 120);
  let body: any;
  try {
    body = await nqCall(async () => { const r = await fetch(`https://api.nasdaq.com/api/calendar/earnings?date=${day}`, { headers: UA, signal: AbortSignal.timeout(4000) } as RequestInit);
      if (!r.ok) throw new Error(`api.nasdaq.com ${r.status}`);
      return r.json(); });
  } catch { throw new FillDeferred(day); }
  if (!body?.data || typeof body.data !== "object") throw new FillDeferred(day); // malformed: not an answer
  if (!nasdaqListsDay(body)) return null;
  const ov = activeOverrides(OVERRIDES, today);
  return nasdaqFillRows(body, day, {
    tracked: (s) => s in U,
    admit: (s, cap) => admitUntracked(0, cap, s in ov),
    nonUsd: (s) => !isUsd(U[s]?.ec ?? "USD"),
  });
}

// ── 0035: estimates as they stood before the print ─────────────────────
const EST = (day: string) => CAL(`est:v1:${day}`);
/** Kept well past a season: the snapshot is the only record of the bar before the print. */
const EST_TTL = 180 * 86400;

/** 0158 bounce 2: the committed bars (`data/est-snapshots.json`), which every colo reads the same way. */
const EST_BUNDLE = estSnapshotsFile as unknown as EstSnapshotsFile;
/** This colo's snapshot of `day`, under the committed one: wherever the file has a bar, every colo grades against it. */
async function readSnap(day: string): Promise<EstSnapshot> {
  return withBundledSnap(await readOwnSnap(day), EST_BUNDLE, day);
}
/** 0164 bounce 1: a company-dated report's committed bar, wherever `snap:est` filed it: the feed's day (`sd`) or the
 *  company's (`d`). Undefined when the file has none, so the colo's own snapshot can still fill the gap. */
const movedBar = (row: Pick<EarningsEvent, "s" | "eE" | "rE">, d: string, sd?: string) => committedBar(EST_BUNDLE, row.s, d, sd, (b) => snapIsBar(row, b));
/** Review: this colo's own snapshot only. The record step compares and writes against it, so a committed bar is never
 *  copied into the colo's cache and a feed that moved since the Keeper's run is written once, not on every read. */
async function readOwnSnap(day: string): Promise<EstSnapshot> {
  try { const hit = await caches.default.match(EST(day)); return hit ? ((await hit.json()) as EstSnapshot) : {}; } catch { return {}; }
}

/** Nasdaq's day calendar: pre-report EPS consensus (`e`) and, on the same basis, the reported EPS (`a`, 0058) for that day's reporters (one call per day, cached). */
// 0097: v3, because v2 copies (7 days) can hold last year's EPS for names whose actual hadn't posted yet.
const NQ_CAL = (day: string) => CAL(`nq:cal:v3:${day}`);
async function nasdaqDay(day: string, today: string, ctx: ExecutionContext): Promise<{ e: Record<string, number>; a: Record<string, number> | null }> {
  const req = NQ_CAL(day);
  const hit = await readJson<{ e: Record<string, number>; a: Record<string, number> | null }>(req);
  if (hit) return hit;
  // A slow Nasdaq must not hold up the calendar, and an empty answer isn't cached for a week.
  const body = await nqCall(() => getJson<any>(`https://api.nasdaq.com/api/calendar/earnings?date=${day}`, UA, 4000));
  const e = nasdaqDayEps(body);
  if (!Object.keys(e).length) throw new Error("nasdaq day calendar empty");
  // Nasdaq adds the `eps` column a day or two after the report (live, Nov 12: none for Nov 11, 225 for Nov 10).
  // Until it does, the actuals are null (rows not judged yet) and the answer is kept an hour, not a week.
  const a = (body?.data?.rows ?? []).some((r: any) => r && "eps" in r) ? nasdaqDayActuals(body) : null;
  const val = { e, a };
  // 0097: Nasdaq posts a day's actuals in batches (before-open names first), so a recent day with a forecast still
  // missing its actual is kept an hour, not a week, or a late batch (Ross, after the close) would wait 7 days.
  const partial = !!a && Object.keys(e).some((s) => !(s in a)) && day >= addDays(today, -4);
  ctx.waitUntil(putJson(req, val, day < today && a && !partial ? 7 * 86400 : 3600));
  return val;
}

/** Nasdaq's figures are dollars: only swap them in for tracked names whose estimates are in dollars too. */
const usdEstimates = (s: string) => s in U && isUsd(U[s].ec ?? "USD");

/**
 * Snapshot unreported rows' estimates; judge reported rows against the snapshot, else Nasdaq's
 * pre-report consensus. Never fails the day: a Nasdaq error leaves Finnhub's figures as they were.
 */
async function preReportDay(day: string, events: EarningsEvent[], today: string, ctx: ExecutionContext, gate?: Promise<void>): Promise<EarningsEvent[]> {
  const own = await readOwnSnap(day);
  const snap = withBundledSnap(own, EST_BUNDLE, day);
  // Also for a reported row whose EPS is on another basis from its estimate (0049): Nasdaq's figure may settle it.
  const figured = (e: EarningsEvent) => e.eA != null || e.rA != null;
  // 0080: a past day with figures always reads it (one cached call per day), to see who Nasdaq lists that day.
  const pastFigures = day < today && events.some(figured);
  const needNq = pastFigures || events.some((e) => (figured(e) && !snap[e.s] && e.eE != null) || (usdEstimates(e.s) && needsEpsBasis(e, snap[e.s]?.eE)));
  const nq = needNq ? await nasdaqDay(day, today, ctx).catch(() => null) : null;
  const pre = applyPreReport(events, snap, nq?.e ?? {}, usdEstimates, day > today, nq?.a);
  // Review of 0158 bounce 2: what to record is decided against this colo's own copy, never the committed bars.
  const updates = day > today ? applyPreReport(events, own, {}, usdEstimates, true).updates : pre.updates;
  // 0080: a row with figures that Nasdaq's day calendar doesn't list is a suspect (`nx`): settlePast checks it
  // against the company's report history. Most are a next-morning listing; the history check tells them apart.
  const listed = pastFigures && nq ? new Set([...Object.keys(nq.e), ...Object.keys(nq.a ?? {})]) : null;
  const out = listed ? pre.events.map((e) => (figured(e) && !listed.has(e.s) ? { ...e, nx: 1 as const } : e)) : pre.events;
  if (Object.keys(updates).length) {
    // Re-read just before writing and add only our entries: another request's newer snapshot survives (0047).
    ctx.waitUntil((async () => {
      await gate; // 0177 bounce 1: after the calendar's day writes
      const latest = await readOwnSnap(day);
      await caches.default.put(EST(day), new Response(JSON.stringify({ ...latest, ...updates }), { headers: { "Cache-Control": `public, max-age=${EST_TTL}`, "Content-Type": "application/json" } }));
    })().catch(() => {}));
  }
  return out;
}

/** Nasdaq's figures are dollars, and an untracked row is shown in dollars: the rule settlePast fills by. */
const dollarFigures = (s: string) => !(s in U) || isUsd(U[s].ec ?? "USD");
/**
 * 0097: past days read for company-dated rows per request. Every such day an override can still date (entries stop
 * applying 14 days on: about 10 weekdays), so a month range answers like a week range (0041) even while newer days
 * hold rows that can't fill yet. Warm reads are cache hits; a cold or failing day is fetched at most every 15 min.
 */
const MOVED_DAYS_MAX = 10;
const NQ_MOVED_FAIL = (day: string) => CAL(`nq:cal:fail:v1:${day}`);
/** 0143: the past trading days a company-dated row in [from, to] can sit on, newest first: the days `preReportMoved`
 *  reads (a weekend or holiday date makes no row there, so it costs no read). */
const tradingDay = (d: string) => ![0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay()) && !HOLIDAYS.some((h) => h.date === d);
const movedDaysIn = (from: string, to: string, today: string): string[] =>
  [...new Set(Object.values(activeOverrides(OVERRIDES, today)).map((o) => o.date).filter((d) => d >= from && d <= to && d < today && d >= addDays(today, -14) && tradingDay(d)))]
    .sort().reverse().slice(0, MOVED_DAYS_MAX);
type NqDayCopy = { e: Record<string, number>; a: Record<string, number> | null };
/** 0143: this colo's cached Nasdaq copies of those days, read before the week reads spend the invocation's subrequests
 *  (a refused cache read looks like a miss: the week and month reads marked PVH and COO "didn't load" on Dec 3 while
 *  the one-day read at the same colo had their figures). Cache only, one read per day (usually 2–4); a miss is
 *  read again later. Not the eve days `preReportMoved` may also read: on the budgeted harness those extra reads took
 *  the budget later steps needed, and more rows ended up "didn't load". */
/** 0217: what `readMovedDays` found for a day: Nasdaq's copy, `null` (Nasdaq said no: a failure remembered, or an error
 *  answer just now), "miss" (fetched just now with no answer: an empty day or a timeout, still worth the client's retry, as
 *  0129 has it), or "open" (no copy and no failure remembered; `preReportMoved` fetches it without reading again). */
type MovedDay = NqDayCopy | null | "miss" | "open";
/** 0217: uncopied days a read fetches fresh ahead of the week (newest first); the rest wait for the late path. */
const MOVED_EARLY_FETCH_MAX = 2;
async function readMovedDays(from: string, to: string, today: string, ctx: ExecutionContext): Promise<Map<string, MovedDay>> {
  const days = from < today ? movedDaysIn(from, to, today) : [];
  const got = await Promise.all(days.map((d) => readJson<NqDayCopy>(NQ_CAL(d))));
  // 0217: and, for a day with no copy, whether its read failed lately. Read late, after the week's calls had spent the
  // subrequests, a refused check looked like no failure and the refused fetch like a miss, so every week read warned
  // "didn't load" for a day no retry fixes (PAYX and KBH on Dec 22, while the cheap one-day read was quiet).
  const failed = await Promise.all(days.map((d, i) => (got[i] ? Promise.resolve(null) : readJson<number>(NQ_MOVED_FAIL(d)))));
  // Review: an uncopied day with no failure remembered is fetched here too (at most MOVED_EARLY_FETCH_MAX), while the
  // budget is whole, or the warning came back each time the 15-minute marker lapsed. An error answer is remembered and
  // quiet; an empty day or a timeout is remembered too but warns this once (the late path's rule).
  const open = days.filter((d, i) => !got[i] && failed[i] == null);
  const fresh = await Promise.all(open.slice(0, MOVED_EARLY_FETCH_MAX).map((d): Promise<MovedDay> => nasdaqDay(d, today, ctx).catch((err) => {
    ctx.waitUntil(putJson(NQ_MOVED_FAIL(d), 1, nqFailTtl(err)));
    return nasdaqAnswered(err) ? null : "miss";
  })));
  const early = new Map(open.slice(0, MOVED_EARLY_FETCH_MAX).map((d, i) => [d, fresh[i]] as const));
  return new Map<string, MovedDay>(days.map((d, i): [string, MovedDay] => [d, got[i] ?? (failed[i] != null ? null : early.has(d) ? early.get(d)! : "open")]));
}
/**
 * 0097: run company-dated rows that `applyToEvents` moved onto a past day through that day's Nasdaq figures (the same
 * cached `nasdaqDay` call the day's own pre-report step makes). `fetchFresh: false` reads the cache only (share text).
 * 0143: `early` holds what `readMovedDays` found before the week reads (0217: `MovedDay`).
 */
async function preReportMoved(events: EarningsEvent[], today: string, ctx: ExecutionContext, fetchFresh = true, unread?: Map<string, boolean>, early?: Map<string, MovedDay>): Promise<EarningsEvent[]> {
  // Non-dollar rows too: they take Nasdaq's pair whole, in dollars (`ec`, re-review of 0097).
  const want = (e: EarningsEvent) => !!e.o && e.d < today && e.eA == null && e.rA == null && !e.c;
  const days = [...new Set(events.filter((e) => want(e) && e.d >= addDays(today, -14)).map((e) => e.d))].sort().reverse().slice(0, MOVED_DAYS_MAX);
  if (!days.length) return events;
  // Cache first; a fresh read only while no failure is remembered for that day (15 min), so a Nasdaq outage never
  // costs these calls on every read (this runs per request, not per day-cache build).
  // 0129: days Nasdaq itself failed (an error answer, or one remembered): no evidence, but no retry will fix it.
  const nqSaidNo = new Set<string>();
  const one = async (d: string) => {
    const e = early?.get(d);
    if (e === null) { nqSaidNo.add(d); return null; } // 0217: failed ahead of the week (remembered, or fetched just now)
    if (e === "miss") return null; // 0217: tried ahead of the week; no second fetch, still warned
    const hit = e && e !== "open" ? e : e === "open" ? null : await readJson<NqDayCopy>(NQ_CAL(d));
    if (hit || !fetchFresh) return hit;
    if (e !== "open" && (await readJson<number>(NQ_MOVED_FAIL(d))) != null) { nqSaidNo.add(d); return null; }
    return nasdaqDay(d, today, ctx).catch((err) => {
      if (nasdaqAnswered(err)) nqSaidNo.add(d);
      ctx.waitUntil(putJson(NQ_MOVED_FAIL(d), 1, nqFailTtl(err)));
      return null;
    });
  };
  const miss = (d: string, key: string) => unread?.set(key, (unread.get(key) ?? false) || !nqSaidNo.has(d));
  const got = await Promise.all(days.map(one));
  // 0129: a day whose Nasdaq figures couldn't be read (a refused read on a spent budget looks like a miss) leaves its
  // rows unproven: the calendar marks them and warns once every other step has had its chance to fill them.
  // A day Nasdaq refused or never answered (a spent budget, a timeout) warns, so the client asks again (0026).
  days.forEach((d, i) => { if (!got[i]) for (const e of events) if (want(e) && e.d === d) miss(d, unreadKey(e.s, d)); });
  // 0158: the pre-report snapshots of the rows about to be filled (the feed's day `sd`, else the company's), cache only,
  // so a row is graded against the bar the sheet grades it against. An unreadable snapshot reads as none.
  // Review: a row the range built without the feed's row (0085: a single day, or a 7-day chunk that splits the company's
  // day from the feed's) has no `sd` and no estimate; its snapshot sits on a nearby weekday, nearest first.
  const bare = (e: EarningsEvent) => !e.sd && e.eE == null && e.rE == null;
  const near = (d: string) => [1, -1, 2, -2, 3, -3, 4, -4].map((k) => addDays(d, k)).filter((x) => ![0, 6].includes(new Date(x + "T12:00:00Z").getUTCDay()));
  const snapDays = [...new Set(events.filter((e) => want(e) && days.some((d, i) => got[i]?.a && e.d === d)).flatMap((e) => [e.sd ?? e.d, ...(bare(e) ? near(e.d) : [])]))];
  const snaps = new Map(await Promise.all(snapDays.map(async (d) => [d, await readSnap(d)] as const)));
  // 0164 bounce 1: the committed bar first, under the feed's day or the company's (`snap:est` files a moved row under the
  // company's day: it never sees `sd`). Only a colo's own copy needs the snapshot reads above; the bundle costs nothing.
  const fileBar = (e: EarningsEvent) => movedBar(e, e.d, e.sd);
  const snapOf = (e: EarningsEvent) => fileBar(e) ?? snaps.get(e.sd ?? e.d)?.[e.s] ?? (bare(e) ? near(e.d).map((d) => snaps.get(d)?.[e.s]).find((x) => x && (x.eE != null || x.rE != null)) : undefined);
  // Review 2: a bare row with no snapshot can't tell a feed estimate that isn't Nasdaq's figure (GME $0.298 against $0.20)
  // and would grade the pair the sheet marks "basis differs". The feed's estimate is read from the nearby weekdays'
  // cached rows (cache only, same report), as a read of the feed's own day left them. A cold neighbour leaves it unknown.
  const feedDays = [...new Set(events.filter((e) => want(e) && bare(e) && !snapOf(e) && days.some((d, i) => got[i]?.a && e.d === d)).flatMap((e) => near(e.d).slice(0, 4)))];
  const feedRows = (await Promise.all(feedDays.map((d) => cachedDayRows(d).catch(() => null)))).flatMap((r) => r ?? []);
  const feedEst = (e: EarningsEvent) => (bare(e) ? feedRows.find((x) => x.s === e.s && x.q === e.q && x.y === e.y && x.eE != null)?.eE : undefined);
  const filled = days.reduce((out, d, i) => { const nq = got[i]; return nq && nq.e ? fillMovedFigures(out, d, nq, dollarFigures, undefined, snapOf, feedEst) : out; }, events);
  // 0129: listed on its day but not judged in this copy: a row old enough for the report-history check depends on
  // that read, so it is unproven until the history answers (settlePast clears it). A newer one is truly pending.
  days.forEach((d, i) => { const nq = got[i]; if (nq?.e) for (const e of filled) if (want(e) && e.d === d && (e.s in nq.e || e.s in (nq.a ?? {})) && needsPastCheck(e, today)) miss(d, unreadKey(e.s, d)); });
  // The release can come the evening before the company's date (HP: call Nov 19 at 10 a.m., release Nov 18 after the
  // close, and Nasdaq lists it on Nov 18). A row Nasdaq's own day doesn't list at all takes the weekday before's pair,
  // well inside 0081's FIGURES_EARLY_DAYS. A row Nasdaq lists on its day but hasn't judged yet waits for that day.
  const eve = days.map((d, i) => {
    const nq = got[i];
    if (!nq?.e) return null;
    const unlisted = new Set(filled.filter((e) => want(e) && e.d === d && !(e.s in nq.e) && !(e.s in (nq.a ?? {}))).map((e) => e.s));
    return unlisted.size ? { d, prev: prevWeekday(d), unlisted } : null;
  }).filter((x): x is { d: string; prev: string; unlisted: Set<string> } => !!x);
  if (!eve.length) return filled;
  const prevGot = await Promise.all(eve.map((x) => one(x.prev)));
  // A market holiday before the company's day has no Nasdaq day to read: that's no evidence lost.
  eve.forEach((x, i) => { if (!prevGot[i] && !HOLIDAYS.some((h) => h.date === x.prev)) for (const s of x.unlisted) miss(x.prev, unreadKey(s, x.d)); });
  const eveDays = [...new Set(filled.filter((e) => want(e) && eve.some((x, i) => prevGot[i]?.a && x.d === e.d && x.unlisted.has(e.s))).flatMap((e) => [e.sd ?? e.d, ...(bare(e) ? near(e.d) : [])]))].filter((d) => !snaps.has(d));
  for (const [d, v] of await Promise.all(eveDays.map(async (d) => [d, await readSnap(d)] as const))) snaps.set(d, v);
  return eve.reduce((out, x, i) => { const nq = prevGot[i]; return nq && nq.e ? fillMovedFigures(out, x.d, nq, dollarFigures, x.unlisted, snapOf, feedEst) : out; }, filled);
}
/**
 * 0201: bare company-dated rows a trading day old (see `wantsFeedActual`) read Finnhub's `/stock/earnings` for their
 * symbol: the sheet's own cached call, so a sheet view and a calendar read share it. At most FEED_ACTUAL_MAX symbols a
 * request, biggest first; a failed read leaves the row as it was (still `fu` if its Nasdaq read failed).
 */
async function feedActuals(events: EarningsEvent[], today: string, env: Env, ctx: ExecutionContext): Promise<EarningsEvent[]> {
  // 0217: from the report day's session on (nowMin), not only a trading day later.
  const ny = todayNY();
  const nowMin = ny.getHours() * 60 + ny.getMinutes();
  const syms = [...new Set(events.filter((e) => wantsFeedActual(e, today, feedDollars, nowMin)).map((e) => e.s))]
    .sort((x, y) => (U[y]?.mc ?? 0) - (U[x]?.mc ?? 0) || cmp(x, y)).slice(0, FEED_ACTUAL_MAX);
  if (!syms.length || !env.FINNHUB_API_KEY) return events;
  // One try each, no 429 retries and a short timeout (as the Nasdaq history reads): a fallback must never spend the
  // request's subrequests or hold the response. A refused or failed read leaves the row as it was, and isn't cached.
  const got = await pool(syms, 4, (s) => cached<any[]>(`fh:stock/earnings?symbol=${s}`, feedListTtlFor(s, today), ctx, async () => {
    const r = await fetch(`${FH}/stock/earnings?symbol=${s}&token=${env.FINNHUB_API_KEY}`, { signal: AbortSignal.timeout(2500) } as RequestInit);
    if (!r.ok) throw new Error(`finnhub.io ${r.status}`);
    return (await r.json()) as any[];
  }));
  // 0222 review: an untracked company's 8-K days make it a domestic filer, which isn't proof of dollars (Canadian
  // Pacific and Enbridge file 8-Ks and report in CAD). Its profile must name USD as well: the sheet's own cached call
  // (same key, 24 h), so the calendar and the sheet's `currency === "USD"` gate agree. A failed read leaves it bare.
  const untracked = syms.filter((s) => !(s in U));
  const profs = await pool(untracked, 4, (s) => cached<any>(`fh:stock/profile2?symbol=${s}`, 86400, ctx, async () => {
    const r = await fetch(`${FH}/stock/profile2?symbol=${s}&token=${env.FINNHUB_API_KEY}`, { signal: AbortSignal.timeout(2500) } as RequestInit);
    if (!r.ok) throw new Error(`finnhub.io ${r.status}`);
    return r.json();
  }));
  const notUsd = new Set(untracked.filter((_, i) => profs[i].status !== "fulfilled" || !profileUsd((profs[i] as PromiseFulfilledResult<any>).value)));
  const lists = new Map(syms.map((s, i) => [s, got[i].status === "fulfilled" && !notUsd.has(s) ? (got[i] as PromiseFulfilledResult<any[]>).value : null]));
  return events.map((e) => (lists.get(e.s) && wantsFeedActual(e, today, feedDollars, nowMin) ? withFeedActual(e, feedQuarterFor(e, lists.get(e.s)), (v) => shareEps(e.s, v)) : e));
}
/** 0217: the lifetime of a company's `/stock/earnings` copy (the sheet's and the calendar's shared key): 15 min from its
 *  company-dated report day to the trading day after, else 6 h. */
const feedListTtlFor = (s: string, today: string) => feedListTtl(activeOverrides(OVERRIDES, today)[s]?.date, today, prevTradingDay(today));
/** The trading day before `d` (weekends and NYSE holidays skipped). */
const prevTradingDay = (d: string) => { let p = addDays(d, -1); while (!tradingDay(p)) p = addDays(p, -1); return p; };
/** 0201: a company whose feed figures are known to be dollars: in the universe, with dollar estimates. 0222: or, outside
 *  it, a domestic filer with committed results 8-Ks (RPM, CAG, MSM: `knownDollars`). */
const feedDollars = (s: string) => knownDollars(s, U, REPORT_DATES.dates as Record<string, unknown[] | undefined>, isUsd);
/** 0129: Nasdaq itself answered with a failure (an error status, a body that isn't JSON), as opposed
 *  to a read that never reached it (the invocation's subrequests spent, a timeout): only the latter is worth a retry. */
const nasdaqAnswered = (err: unknown) => err instanceof SyntaxError || /^api\.nasdaq\.com \d{3}$/.test(String((err as Error)?.message ?? ""));
const prevWeekday = (d: string) => { let p = addDays(d, -1); while ([0, 6].includes(new Date(p + "T12:00:00Z").getUTCDay())) p = addDays(p, -1); return p; };

/**
 * 0080: Nasdaq's day calendar for `day` doesn't list `sym` (the calendar's `nx` test), through the same cached call
 * the calendar makes, so a cold colo (a link unfurl) answers like a warm one. Only asked once the history already
 * says no report (rare). A failed or empty read is false: the figures stay, as on the calendar.
 */
/** 0083: Nasdaq's day calendar lists `sym` on `day` (one cached call; a failed read is false: no evidence). */
async function nasdaqDayLists(sym: string, day: string, today: string, ctx: ExecutionContext): Promise<boolean> {
  const hit = await nasdaqDay(day, today, ctx).catch(() => null);
  return !!hit && (sym in (hit.e ?? {}) || sym in (hit.a ?? {}));
}
async function nasdaqDayOmits(sym: string, day: string, today: string, ctx: ExecutionContext): Promise<boolean> {
  const hit = await nasdaqDay(day, today, ctx).catch(() => null);
  return !!hit && typeof hit.e === "object" && !(sym in hit.e) && !(sym in (hit.a ?? {}));
}

// ── 0015: cross-check the next 14 days against Nasdaq's per-day calendar ──
// A second opinion, never on the critical path: a request that may build the window fetches at most
// NQX_PER_BUILD missing days (one builder per colo per minute, no 429 retries, a short timeout), failures are
// remembered for 15 minutes, and everything else reads the folded window from the cache only.
/** Keep what the calendar can show: tracked names, anything big enough, and timed mid-size listings (0105). */
const keepNq = (s: string, cap: number, h: Session) => keepNasdaq(s in U, cap, h);
/** The folded window, read in one cache lookup (written once every day in it has loaded). */
const NQX_IDX = (today: string) => CAL(`nq:x:idx:v1:${today}`);
const NQX_DAY = (day: string) => CAL(`nq:x:v1:${day}`);
/** 0114 bounce 1: the same day kept for NQW_STALE_MS, served while the fresh copy is fetched again (never folded, never shared). */
const NQX_STALE = (day: string) => CAL(`nq:x:stale:v1:${day}`);
/** 0110: the same day's untracked listings → dollar cap (millions), written beside it, so the calendar can admit by size. */
const NQX_CAP = (day: string) => CAL(`nq:x:cap:v1:${day}`);
const NQX_FAIL = CAL("nq:x:fail:v1");
const NQX_LOCK = CAL("nq:x:lock:v1");
const NQX_PER_BUILD = 2;

async function readJson<T>(req: Request): Promise<T | null> {
  try { const hit = await caches.default.match(req); return hit ? ((await hit.json()) as T) : null; } catch { return null; }
}
const putJson = (req: Request, val: unknown, ttl: number) =>
  caches.default.put(req, new Response(JSON.stringify(val), { headers: { "Cache-Control": `public, max-age=${ttl}`, "Content-Type": "application/json" } })).catch(() => {});

/** One Nasdaq day as symbol → session. No 429 retries (this is optional data); a malformed answer is a failure, an empty day (`rows: null`) is not. */
/** 0110: plus the day's untracked dollar caps (`c`), from the same call. */
async function fetchNasdaqDayFull(day: string, ms = 2500): Promise<{ h: NqDay; c: NqCaps }> {
  const body = await nqCall(async () => { const r = await fetch(`https://api.nasdaq.com/api/calendar/earnings?date=${day}`, { headers: UA, signal: AbortSignal.timeout(ms) } as RequestInit);
    if (!r.ok) throw new Error(`api.nasdaq.com ${r.status}`);
    return (await r.json()) as any; });
  if (!body?.data || typeof body.data !== "object" || !("rows" in body.data)) throw new Error("nasdaq day calendar malformed");
  return { h: nasdaqDaySessions(body, keepNq), c: nasdaqDayCaps(body, (s) => s in U) };
}
/**
 * Cache a fetched day. Caps outlive the sessions (review of #192): a day's list is rebuilt after it passes out of
 * the window (the report itself), and a $10B company admitted by size must not drop back to the revenue gate then.
 * An empty map never overwrites a fuller one's place for long (it is the same day's answer, an hour).
 */
const NQX_CAP_TTL = 45 * 86400;
const storeNqDay = (day: string, v: { h: NqDay; c: NqCaps }) => {
  const ttl = Object.keys(v.h).length ? 21600 : 3600;
  return Promise.all([putJson(NQX_DAY(day), v.h, ttl), ...(Object.keys(v.h).length ? [putJson(NQX_STALE(day), v.h, NQW_STALE_MS / 1000)] : []), putJson(NQX_CAP(day), v.c, Object.keys(v.c).length ? NQX_CAP_TTL : 3600)]);
};

/** How far ahead a next report's Nasdaq day is read on demand (later days rarely carry a session). */
const NQ_ON_DEMAND_REACH = 45;
/**
 * 0057: one upcoming Nasdaq day, read on demand (the habit past moves are measured with), so it never waits
 * for the 0015 window to reach that date. Shares the window's day cache and failure memory: one call per day
 * per colo every 6 h, none for 15 minutes after a failure, and never throws (null = Nasdaq can't say). No
 * promise is shared across requests (a cancelled request must not strand another); the cache absorbs repeats.
 */
async function nasdaqDayOnDemand(day: string, today: string, ctx: ExecutionContext, env?: Env): Promise<NqDay | null> {
  // Nasdaq wipes a past day's sessions (LESSONS 2026-11-11), and far-off days rarely carry one.
  if (day < today || day > addDays(today, NQ_ON_DEMAND_REACH)) return null;
  const hit = await readJson<NqDay>(NQX_DAY(day));
  if (hit) return hit;
  // 0114 bounce 3 review: a fresh copy another colo shared is as good as this colo's (no Nasdaq call for it).
  if (env?.SUPPORT) { const got = sharedDays(await sheetShared(env), [day], Date.now())[day]; if (got) return got.h; }
  const failed = (await readJson<Record<string, number>>(NQX_FAIL)) ?? {};
  if (failed[day] > Date.now()) return null;
  try {
    const v = await fetchNasdaqDayFull(day);
    ctx.waitUntil(storeNqDay(day, v));
    return v.h;
  } catch (e) {
    // 0059: a slow answer (over the sheet's 2.5 s) isn't remembered as a failure, so the 4 s background fill can
    // still load that day; a refusal or a malformed answer is.
    if ((e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError") return null;
    // Re-read and merge, so another day's remembered failure survives (0047).
    ctx.waitUntil((async () => putJson(NQX_FAIL, { ...((await readJson<Record<string, number>>(NQX_FAIL)) ?? {}), [day]: Date.now() + 15 * 60_000 }, 900))());
    return null;
  }
}

/** 0060: a session the two calendars disagreed on, remembered per company for MS_DAYS after the report. */
interface ContestMemo { date: string; feed: Session; nasdaq: Session }
const MS_KEY = (sym: string) => CAL(`ms:v1:${sym}`);
const MS_DAYS = 30;
const MS_TTL = 60 * 86400;

/** The background fill's timeout: Nasdaq's day calendar answers in 1.2–3.3 s (0059), so 2.5 s lost whole days. */
const NQX_BUILD_TIMEOUT = 4000;
const SESSION_PLAIN: Record<Session, string> = { bmo: "before the open", amc: "after the close", dmh: "during market hours", "": "" };
const WHEN_LONG: Record<Session, string> = { bmo: "before the opening bell", amc: "after the close", dmh: "during market hours", "": "" };

/**
 * 0114 bounce 3: a Workers Free invocation gets 50 subrequests, and Cache API and KV calls count (the limits page:
 * "share the same quota as subrequests"). A calendar read made 70–150, so the window's day reads, which came late,
 * failed (each a silent miss: `readJson` → null) and the fill's own Nasdaq fetch threw "Too many subrequests". That
 * is why a read in three came back unchecked while Nasdaq was fine. A call refused for that reason is not Nasdaq's
 * failure, so it's never remembered as one.
 */
const overBudget = (e: unknown) => /subrequest/i.test(String((e as Error)?.message ?? e));

/**
 * The window's Nasdaq listings. The folded copy when this colo has one; otherwise the KV share first (one cached
 * read holds every day: 0114 bounce 3). A shared day fetched within the hour is taken as is; for the rest this colo's
 * own copy (fetched more recently than the share is rewritten) wins, else the share's fresh one, else a stale copy (the
 * share's, else this colo's). With `build`, days with no copy at all are fetched now (up to NQX_PER_BUILD, if this
 * request takes the per-colo lock; the wait is bounded by NQX_BUILD_TIMEOUT), early in the request, while the
 * invocation still has subrequests left. Stale days are refreshed by `/api/xcheck/fill`. Null: nothing to compare.
 */
async function nasdaqWindow(today: string, ctx: ExecutionContext, build: boolean, want?: (d: string) => boolean, env?: Env, reads?: RangeReads): Promise<NqWindow | null> {
  const folded = await readJson<NqWindow>(NQX_IDX(today));
  if (folded) return folded;
  const days = windowDays(today);
  const loaded: Record<string, NqDay> = {};
  const now = Date.now();
  // 0114: a day another colo fetched (shared through KV) counts as loaded here, and isn't fetched again.
  const shared = env?.SUPPORT ? await windowSharedOnce(env, reads) : null;
  const fresh = sharedDays(shared, days, now);
  const recent = (d: string) => !!fresh[d] && now - (shared?.days?.[d]?.at ?? 0) < NQW_RECENT_MS;
  for (const d of days) if (recent(d)) loaded[d] = fresh[d].h;
  // This colo's own copies cost a call per day, so they're read only for the days on screen (`want`; every day when
  // none is given): the share covers the rest of the window in one read, and a calendar read's budget belongs to its
  // weeks (live, 2026-11-27 10:30 UTC: 20 day reads plus a fill ahead of a cold colo's week left it "Couldn't load").
  const own = (d: string) => !shared || !want || want(d); // no share to lean on: every day, as before
  let missing: string[] = [];
  await Promise.all(days.filter((d) => !recent(d)).map(async (d) => {
    const v = fresh[d] && !own(d) ? null : own(d) ? await readJson<NqDay>(NQX_DAY(d)) : null;
    if (v) loaded[d] = v; else if (fresh[d]) loaded[d] = fresh[d].h; else missing.push(d);
  }));
  missing = missing.sort();
  // 0114 bounce 1: a day with no fresh copy anywhere serves its stale one (the share's, else this colo's) while it's
  // fetched again. It stays in `missing`, so the refresh still runs.
  const stale: string[] = [];
  if (missing.length) {
    for (const [d, v] of Object.entries(staleDays(shared, missing, now))) { loaded[d] = v.h; stale.push(d); }
    await Promise.all(missing.filter((d) => !loaded[d] && own(d)).map(async (d) => { const v = await readJson<NqDay>(NQX_STALE(d)); if (v) { loaded[d] = v; stale.push(d); } }));
  }
  const none = missing.filter((d) => !loaded[d]);
  if (build && none.length) {
    const got = await fillWindow(none, today, ctx, want, env, true).catch(() => ({}) as Record<string, NqDay>);
    for (const [d, h] of Object.entries(got)) loaded[d] = h;
  }
  if (!Object.keys(loaded).length) return null;
  const w: NqWindow = { from: today, to: windowEnd(today), loaded: Object.keys(loaded).sort(), idx: buildIndex(loaded), ...(stale.length ? { stale: stale.sort() } : {}) };
  // A window with a stale day is never folded into the hour-long index: the index skips the refresh.
  if (w.loaded.length === days.length && !stale.length) ctx.waitUntil(putJson(NQX_IDX(today), w, 3600));
  return w;
}
/**
 * 0246: the cross-check window as a ticker sheet reads it, kept in this isolate's memory for a minute. Building it reads
 * the shared KV copy (`NQW_LOCAL`) and up to 20 day copies, parses them and indexes every listing. While any day is stale
 * (Nasdaq down: 0233) the result is never folded into `NQX_IDX`, so every cold sheet rebuilt it: 2.5–5 ms of CPU each in
 * workerd, on top of a cold sheet's ~7 ms, over the free plan's 10 ms (Cloudflare 1102, the whole isolate down).
 * Only the resolved window is shared (never a pending promise: one request must not wait on another's I/O), and nobody
 * mutates it (`withDay` copies). As fresh as `NQW_LOCAL`'s own 60 s copy. The calendar and `/api/xcheck/fill` read their own.
 */
export const SHEET_WIN_MS = 60_000;
let sheetWin: { today: string; at: number; cache: Cache; w: NqWindow | null } | null = null;
export async function sheetWindow(today: string, ctx: ExecutionContext, env: Env, now: () => number = Date.now): Promise<NqWindow | null> {
  const m = sheetWin, cache = caches.default; // a copy of what this cache held (tests swap the cache: a new one starts empty)
  if (m && m.today === today && m.cache === cache && now() - m.at >= 0 && now() - m.at < SHEET_WIN_MS) return m.w;
  // Review: a build that threw stays this request's alone. A null window is an answer (no day cached anywhere: Nasdaq down
  // past the stale copies' 24 h, production's state for days) and is exactly what every sheet was rebuilding.
  let failed = false;
  const w = await nasdaqWindow(today, ctx, false, undefined, env).catch(() => { failed = true; return null; });
  if (!failed) sheetWin = { today, at: now(), cache, w };
  return w;
}
/** A shared day this young is taken without reading this colo's copy (the share is rewritten only past an hour). */
const NQW_RECENT_MS = 3600_000;

/**
 * Fetch up to NQX_PER_BUILD of the `missing` days (one builder per colo per minute). What's fetched goes to the KV
 * share first (every colo reads it), then to this colo's cache. `wait`: the caller needs the days now (awaited, and
 * returned); otherwise the fill runs after the response. Returns the days it got (empty when not waited on).
 */
async function fillWindow(missing: string[], today: string, ctx: ExecutionContext, want?: (d: string) => boolean, env?: Env, wait = false): Promise<Record<string, NqDay>> {
  if (await caches.default.match(NQX_LOCK).catch(() => true)) return {};
  await caches.default.put(NQX_LOCK, new Response("1", { headers: { "Cache-Control": "public, max-age=60" } })).catch(() => {});
  const failed = (await readJson<Record<string, number>>(NQX_FAIL)) ?? {};
  const now = Date.now();
  // 0061: the days the request is showing come first (then nearest first), so a cold week view fills itself.
  const first = (d: string) => (want?.(d) ? 0 : 1);
  const take = missing.filter((d) => !(failed[d] > now)).sort((a, b) => first(a) - first(b) || cmp(a, b)).slice(0, NQX_PER_BUILD);
  if (!take.length) return {};
  const out: Record<string, NqDay> = {};
  const run = (async () => {
    const got = await pool(take, 2, (d) => fetchNasdaqDayFull(d, NQX_BUILD_TIMEOUT));
    const fails: Record<string, number> = {};
    const share: Record<string, NqShareDay> = {};
    got.forEach((r, i) => {
      if (r.status === "fulfilled") { share[take[i]] = { h: r.value.h, c: r.value.c, at: Date.now() }; out[take[i]] = r.value.h; }
      else if (!overBudget(r.reason)) fails[take[i]] = now + 15 * 60_000;
    });
    const writes = (async () => {
      if (env && Object.keys(share).length) await offerWindow(env, share, today).catch(() => {});
      await Promise.all(got.map((r, i) => (r.status === "fulfilled" ? storeNqDay(take[i], r.value) : null)));
      // Re-read and merge, so another request's remembered failure survives (0047).
      if (Object.keys(fails).length) await putJson(NQX_FAIL, { ...((await readJson<Record<string, number>>(NQX_FAIL)) ?? {}), ...fails }, 900);
    })().catch(() => {});
    // The fill itself is already waited on (by the caller, or by waitUntil), so its writes are too.
    await writes;
  })().catch(() => {});
  // 0059: unless the caller needs the days, the fill runs after the response; the next read has them.
  if (wait) await run; else ctx.waitUntil(run);
  return out;
}

/**
 * 0114 bounce 3: `GET /api/xcheck/fill` runs the window's fill in an invocation of its own, so its Nasdaq calls and
 * writes never compete with a calendar read for the 50 subrequests. The calendar page calls it when an answer comes
 * back unchecked, just before its re-read. Same lock, failure memory and two-day cap as before: no extra Nasdaq calls.
 */
async function xcheckFill(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const done = (filling: string[], missing = 0) => new Response(JSON.stringify({ missing, filling, warnings: [] }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  // Another fill on this colo this minute: nothing to do (one cached read, so a burst of these costs almost nothing).
  if (await caches.default.match(NQX_LOCK).catch(() => true)) return done([]);
  const today = iso(todayNY());
  const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
  const ok = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const want = ok(from) && ok(to) ? (d: string) => d >= from && d <= to : undefined;
  const w = await nasdaqWindow(today, ctx, false, undefined, env).catch(() => null);
  const missing = windowDays(today).filter((d) => !w?.loaded.includes(d) || !!w?.stale?.includes(d));
  const got = missing.length ? await fillWindow(missing, today, ctx, want, env, true).catch(() => ({})) : {};
  return done(Object.keys(got).sort(), missing.length);
}

// ── 0114: the window's days every colo reads ──
// Same pattern as 0110's caps: one small KV record (day → sessions, caps, fetch time), a 60 s per-colo copy in front of
// it, and a write only when this colo fetched a day the record lacks or holds stale. Writes are capped per colo and,
// in the record itself, for all colos together (`NQW_GLOBAL_WRITES_PER_DAY`).
const NQW_KV = "nqw:v1";
const NQW_KV_TTL = 2 * 86400;
const NQW_LOCAL = CAL("nqw:local:v1");
const NQW_WLOCK = CAL("nqw:kv:w:v1");
/** KV's free tier (1,000 writes a day) is shared with the support inbox and the other memos. */
const NQW_WRITES_PER_DAY = 12;
/** One offer in flight per isolate, claimed synchronously. */
let nqwOffering = false;
/** The shared window (null: none yet, or unreadable: this only ever adds evidence). */
async function readWindowShared(env: Env): Promise<NqShareDoc | null> {
  if (!env.SUPPORT) return null;
  const local = await readJson<{ m: NqShareDoc | null }>(NQW_LOCAL);
  if (local) return local.m;
  try {
    const v = await env.SUPPORT.get(NQW_KV, { cacheTtl: 60 });
    const parsed = v ? JSON.parse(v) : null;
    const m = shareDocOk(parsed) ? parsed : null;
    await putJson(NQW_LOCAL, { m }, 60);
    return m;
  } catch { return null; }
}
/**
 * 0246: the parsed shared window as a ticker sheet's on-demand day lookup reads it, kept in this isolate for 30 s. With
 * Nasdaq down no day is in this colo's cache, so every cold sheet parsed the whole document again, once or twice. Only
 * the resolved value is kept (never mutated: readers look days up), and only for `nasdaqDayOnDemand` (sheets, kids' why):
 * the calendar's range reads keep their own per-invocation reads (0177). This isolate's own write replaces it at once (`offerWindow`).
 */
const NQW_MEMO_MS = 30_000;
let nqwMemo: { at: number; kv: KvLike; cache: Cache; m: NqShareDoc | null } | null = null;
const rememberNqw = (env: Env, m: NqShareDoc | null) => { if (env.SUPPORT) nqwMemo = { at: Date.now(), kv: env.SUPPORT, cache: caches.default, m }; };
async function sheetShared(env: Env): Promise<NqShareDoc | null> {
  const memo = nqwMemo, age = Date.now() - (memo?.at ?? 0);
  if (memo && memo.kv === env.SUPPORT && memo.cache === caches.default && age >= 0 && age < NQW_MEMO_MS) return memo.m;
  const m = await readWindowShared(env);
  rememberNqw(env, m); // null: no document in KV (readWindowShared answers null on a failed read too; 30 s at most)
  return m;
}
/**
 * 0177: the cache and KV reads every week of one range read alike (each costs one of the invocation's 50 subrequests).
 * A two-week read used to repeat them per week: the second week's 10 cap reads plus the shared documents pushed both
 * range calls past the budget on a cold colo, and every weekday came back "Couldn't load" with its rows present.
 * Per invocation, never per isolate: concurrent requests must not see each other's reads.
 */
interface RangeReads {
  caps: Map<string, Promise<NqCaps | null>>;
  fail?: Promise<Record<string, number> | null>;
  capsShared?: Promise<CapDoc | null | undefined>;
  winShared?: Promise<NqShareDoc | null>;
  /** 0177 bounce 1: opens once the range's weeks have settled. Background writes that don't warm the calendar (the bar
   *  snapshots' re-read and write, the caps offer) wait for it, so a cold week's day writes come first in the budget. */
  gate?: Promise<void>;
}
const newRangeReads = (): RangeReads => ({ caps: new Map() });
const windowSharedOnce = (env: Env, reads?: RangeReads) => (reads ? (reads.winShared ??= readWindowShared(env)) : readWindowShared(env));
/** Offer freshly fetched days (runs inside the fill's waitUntil). Read-merge-write; never writes after a failed read. */
async function offerWindow(env: Env, fetched: Record<string, NqShareDay>, today: string): Promise<void> {
  const kv = env.SUPPORT;
  if (!kv || nqwOffering) return;
  const utc = new Date().toISOString().slice(0, 10);
  const seen = await readWindowShared(env);
  if (!shareGrows(seen, fetched, Date.now()) || !shareBudgetLeft(seen, utc)) return;
  nqwOffering = true;
  try {
    if (await caches.default.match(NQW_WLOCK).catch(() => true)) return; // another isolate on this colo is writing
    await putJson(NQW_WLOCK, 1, 30);
    const countKey = CAL(`nqw:n:v1:${utc}`);
    const n = (await readJson<number>(countKey)) ?? 0;
    if (n >= NQW_WRITES_PER_DAY) return;
    const raw = await kv.get(NQW_KV).catch(() => undefined);
    if (raw === undefined) return;
    let latest: NqShareDoc | null = null;
    try { const p = raw ? JSON.parse(raw) : null; latest = shareDocOk(p) ? p : null; } catch { latest = null; } // corrupt: rewrite it
    if (!shareGrows(latest, fetched, Date.now()) || !shareBudgetLeft(latest, utc)) { await putJson(NQW_LOCAL, { m: latest }, 60); rememberNqw(env, latest); return; }
    const merged = mergeShare(latest, fetched, today, utc);
    try { await kv.put(NQW_KV, JSON.stringify(merged), { expirationTtl: NQW_KV_TTL }); } catch { return; }
    await Promise.all([putJson(countKey, n + 1, 86400), putJson(NQW_LOCAL, { m: merged }, 60)]);
    rememberNqw(env, merged);
  } finally { nqwOffering = false; }
}

// ── 0083: Nasdaq date contests every colo can read ──
// The window above is per data center (caches.default), so a contest seen on a warm colo vanished on a cold one,
// and PDD/WSM flipped back to "results expected". One small KV record holds the day contests seen in the last
// XMEMO_DAYS. Reads are edge-cached by KV (60 s). A write happens only when a read finds something the record
// doesn't hold yet, and at most once per change per colo per day (a cache marker), well inside KV's free writes.
const XC_KEY = "xc:v1";
const XC_TTL = (XMEMO_DAYS + 1) * 86400;
const fnv = (str: string) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0; return h.toString(36); };
/** Per-colo copy of the KV record (60 s) in front of KV, so a busy colo reads KV about once a minute. */
const XC_LOCAL = CAL("xc:local:v1");
/** At most this many KV writes per colo per day (the namespace also holds the support inbox; KV's free tier is 1,000 writes a day). */
const XC_WRITES_PER_DAY = 25;
async function readMemos(env: Env): Promise<XMemos | null> { return (await readMemosOk(env)).m; }
/** 0177 bounce 1: `ok` false when the KV read failed or was refused (no answer), not when there is no document. */
async function readMemosOk(env: Env): Promise<{ m: XMemos | null; ok: boolean }> {
  if (!env.SUPPORT) return { m: null, ok: true };
  const local = await readJson<{ m: XMemos | null }>(XC_LOCAL);
  if (local) return { m: local.m, ok: true };
  let m: XMemos | null;
  try {
    const v = await env.SUPPORT.get(XC_KEY, { cacheTtl: 60 });
    m = v ? (JSON.parse(v) as XMemos) : null;
  } catch { return { m: null, ok: false }; }
  await putJson(XC_LOCAL, { m }, 60).catch(() => {});
  return { m, ok: true };
}
function rememberContests(env: Env, ctx: ExecutionContext, memos: XMemos | null, found: { s: string; d: string; c: Cross | null; clear?: boolean }[], today: string): void {
  const kv = env.SUPPORT;
  const next = kv ? noteContests(memos, found, today) : null;
  if (!kv || !next) return;
  ctx.waitUntil((async () => {
    // Last writer wins (KV has no compare-and-set): merge onto the newest copy this colo can see, so another colo's
    // contest usually survives, and a lost one comes back on that colo's next read of it.
    const mark = CAL(`xc:w:v1:${today}:${fnv(JSON.stringify(found.map((f) => [f.s, f.d, f.c?.x ?? "", f.c?.xd ?? "", f.clear ? 1 : 0])))}`);
    if (await caches.default.match(mark).catch(() => null)) return;
    const countKey = CAL(`xc:n:v1:${today}`);
    const n = (await readJson<number>(countKey)) ?? 0;
    if (n >= XC_WRITES_PER_DAY) return;
    const latest = await kv.get(XC_KEY).then((v) => (v ? (JSON.parse(v) as XMemos) : null)).catch(() => memos);
    const merged = noteContests(latest, found, today);
    if (!merged) { await putJson(mark, 1, 3600); return; }
    try {
      await kv.put(XC_KEY, JSON.stringify(merged), { expirationTtl: XC_TTL });
    } catch { return; } // not marked: the next read retries
    await Promise.all([putJson(mark, 1, 86400), putJson(countKey, n + 1, 86400), putJson(XC_LOCAL, { m: merged }, 60)]);
  })().catch(() => {}));
}

// ── 0104: the sheet's session verdicts every colo's calendar and ICS can read ──
// Same pattern as the day contests above: one small KV record, a 60 s per-colo copy in front of it, a write only
// when a verdict changes, and its own small per-colo daily write cap (the namespace's free tier is shared).
const SL_KEY = "sl:v1";
const SL_TTL = (LEAD_MEMO_DAYS + 1) * 86400;
const SL_LOCAL = CAL("sl:local:v1");
const SL_WRITES_PER_DAY = 10;
async function readLeads(env: Env): Promise<SessionLeads | null> { return (await readLeadsOk(env)).m; }
/** 0177 bounce 1: as `readMemosOk`. */
async function readLeadsOk(env: Env): Promise<{ m: SessionLeads | null; ok: boolean }> {
  if (!env.SUPPORT) return { m: null, ok: true };
  const local = await readJson<{ m: SessionLeads | null }>(SL_LOCAL);
  if (local) return { m: local.m, ok: true };
  let m: SessionLeads | null;
  try {
    const v = await env.SUPPORT.get(SL_KEY, { cacheTtl: 60 });
    m = v ? (JSON.parse(v) as SessionLeads) : null;
  } catch { return { m: null, ok: false }; }
  await putJson(SL_LOCAL, { m }, 60).catch(() => {});
  return { m, ok: true };
}
function rememberLead(env: Env, ctx: ExecutionContext, memos: SessionLeads | null, s: string, d: string, lead: { h: "bmo" | "amc"; f: "bmo" | "amc"; u?: 1 } | null, today: string): void {
  const kv = env.SUPPORT;
  if (!kv || !noteLead(memos, s, d, lead, today)) return;
  ctx.waitUntil((async () => {
    const countKey = CAL(`sl:n:v1:${today}`);
    const n = (await readJson<number>(countKey)) ?? 0;
    if (n >= SL_WRITES_PER_DAY) return;
    // Last writer wins: merge onto the newest copy, so another company's verdict usually survives.
    const latest = await kv.get(SL_KEY).then((v) => (v ? (JSON.parse(v) as SessionLeads) : null)).catch(() => undefined);
    // Review: a failed read never writes the local copy over other companies' verdicts.
    if (latest === undefined) return;
    const merged = noteLead(latest, s, d, lead, today);
    if (!merged) return;
    try {
      await kv.put(SL_KEY, JSON.stringify(merged), { expirationTtl: SL_TTL });
    } catch { return; }
    await Promise.all([putJson(countKey, n + 1, 86400), putJson(SL_LOCAL, { m: merged }, 60)]);
  })().catch(() => {}));
}

async function fetchCalendarDay(day: string, env: Env, caps: NqCaps = {}, today = iso(todayNY())): Promise<EarningsEvent[]> {
  return (await fetchCalendarDayListed(day, env, caps, today)).rows;
}
/** The day call, plus whether the feed listed any row for the day at all (0133: tracked or not). */
async function fetchCalendarDayListed(day: string, env: Env, caps: NqCaps = {}, today = iso(todayNY())): Promise<{ rows: EarningsEvent[]; listed: boolean }> {
  const data = await getJson<{ earningsCalendar: any[] }>(`${FH}/calendar/earnings?from=${day}&to=${day}&token=${env.FINNHUB_API_KEY}`);
  const raw = data.earningsCalendar ?? [];
  // 0118 review: a truncated week's day calls see the same horizon as the range call.
  if (feedGoneDays([day], raw.map((r: any) => String(r.date)), today).length) throw new FeedGone(day);
  return { rows: toEvents(raw, caps), listed: raw.some((r: any) => String(r.date) === day) };
}

/** 0110: a day written before the Nasdaq window had loaded is kept this long, so a $10B+ company isn't missed for 30 min. */
const CAL_TTL_UNSIZED = 300;
/**
 * 0110: Nasdaq's untracked dollar caps (cache only: the window and on-demand reads fetch them), folded over the 0015
 * window and `days`. `complete` is false while some window day has no cap map yet and isn't a remembered failure
 * (a company's Nasdaq day can differ from the feed's, so the whole window counts; a Nasdaq outage never keeps the
 * short lifetime going).
 */
async function nasdaqCaps(days: string[], today: string, env?: Env, ctx?: ExecutionContext, reads?: RangeReads): Promise<{ caps: NqCaps; complete: boolean }> {
  const win = windowDays(today);
  const want = [...new Set([...win, ...days])];
  const capOf = (d: string) => {
    if (!reads) return readJson<NqCaps>(NQX_CAP(d));
    let p = reads.caps.get(d);
    if (!p) reads.caps.set(d, (p = readJson<NqCaps>(NQX_CAP(d))));
    return p;
  };
  const now = Date.now();
  const sharedCaps = (doc: NqShareDoc | null | undefined, d: string) => { const e = doc?.days?.[d]; return e && typeof e.at === "number" && e.at <= now && e.c && typeof e.c === "object" ? e.c : null; };
  // 0177: a day the window share sized costs no cap read of its own, if the share was read for this range (the window
  // read, or a cold read ahead of its week; not on the folded-index path). Empty shared caps leave this colo's copy.
  const pre = reads?.winShared ? await reads.winShared : null;
  // 0177 bounce 1: at any age (caps are 45-day data; the share is rewritten with the newest a colo fetched): past the
  // share's 6 h these were 15 cap reads, and they put a cold week's range call and day writes past the 50th subrequest.
  const sizedNow = (d: string) => { const c = sharedCaps(pre, d); return c && Object.keys(c).length ? c : null; };
  const [got, failed, shared] = await Promise.all([
    Promise.all(want.map((d) => sizedNow(d) ?? capOf(d))),
    reads ? (reads.fail ??= readJson<Record<string, number>>(NQX_FAIL)) : readJson<Record<string, number>>(NQX_FAIL),
    env ? (reads ? (reads.capsShared ??= readCapsShared(env)) : readCapsShared(env)) : Promise.resolve(undefined),
  ]);
  // 0114 review: a day this colo hasn't fetched but the window share holds (fresh) comes with that call's caps: sized.
  if (env?.SUPPORT && got.some((c) => c == null)) {
    // 0114 bounce 3 review: caps are 45-day data, so a shared day's caps count past its 6 h (sessions don't); colos no
    // longer copy the share into their own cache.
    const doc = await windowSharedOnce(env, reads);
    want.forEach((d, i) => { if (got[i] == null) got[i] = sharedCaps(doc, d); });
  }
  // 0110 bounce: a day another colo has sized counts as sized here too (this colo's Nasdaq calls may keep failing).
  const complete = want.every((d, i) => got[i] != null || Object.keys(shared?.[d] ?? {}).length > 0 || !win.includes(d) || (failed?.[d] ?? 0) > now);
  if (env && ctx && shared !== undefined) {
    const local: CapDoc = {};
    want.forEach((d, i) => { if (got[i]) local[d] = got[i]!; });
    offerCaps(env, ctx, shared, local, today, reads?.gate);
  }
  return { caps: foldCaps([...got, ...want.map((d) => shared?.[d])]), complete };
}

// ── 0110 bounce: Nasdaq's caps every colo reads ──
// Same pattern as 0083/0104/0111: one small KV record (day → untracked caps), a 60 s per-colo copy in front of it,
// and a write only when this colo holds a symbol the record lacks (read-merge-write, a per-colo daily cap).
const NQC_KV = "nqcap:v1";
/** Days kept in the record: the window ahead, and two weeks back (a passed day's list is rebuilt after the report). */
const NQC_KEEP_DAYS = 14;
const NQC_KV_TTL = 30 * 86400;
const NQC_LOCAL = CAL("nqcap:local:v1");
const NQC_WLOCK = CAL("nqcap:kv:w:v1");
/** KV's free tier (1,000 writes a day) is shared with the support inbox and the other memos. */
const NQC_WRITES_PER_DAY = 24;
const capDocOk = (v: unknown): v is CapDoc => !!v && typeof v === "object" && !Array.isArray(v);
/** Review: parsed once per isolate per NQC_MEMO_MS (a range runs up to three weeks in parallel, each asking). */
const NQC_MEMO_MS = 30_000;
let nqcMemo: { at: number; m: CapDoc | null } | null = null;
/** One offer in flight per isolate, claimed synchronously (parallel weeks would otherwise each pass the cache lock). */
let nqcOffering = false;
/** The shared record (null: KV holds none yet), or undefined when it can't be read (never written over then). */
async function readCapsShared(env: Env): Promise<CapDoc | null | undefined> {
  if (!env.SUPPORT) return undefined;
  if (nqcMemo && Date.now() - nqcMemo.at >= 0 && Date.now() - nqcMemo.at < NQC_MEMO_MS) return nqcMemo.m;
  const m = await readCapsSharedUncached(env);
  if (m !== undefined) nqcMemo = { at: Date.now(), m };
  return m;
}
async function readCapsSharedUncached(env: Env): Promise<CapDoc | null | undefined> {
  if (!env.SUPPORT) return undefined;
  const local = await readJson<{ m: CapDoc | null }>(NQC_LOCAL);
  if (local) return local.m;
  try {
    const v = await env.SUPPORT.get(NQC_KV, { cacheTtl: 60 });
    const parsed = v ? JSON.parse(v) : null;
    const m = capDocOk(parsed) ? parsed : null;
    await putJson(NQC_LOCAL, { m }, 60);
    return m;
  } catch { return undefined; }
}
function offerCaps(env: Env, ctx: ExecutionContext, shared: CapDoc | null, local: CapDoc, today: string, gate?: Promise<void>): void {
  const kv = env.SUPPORT;
  const keepFrom = addDays(today, -NQC_KEEP_DAYS);
  if (!kv || nqcOffering || !capsGrow(shared, local, keepFrom)) return;
  nqcOffering = true;
  ctx.waitUntil((async () => {
    await gate;
    if (await caches.default.match(NQC_WLOCK).catch(() => true)) return; // another isolate on this colo is writing
    await putJson(NQC_WLOCK, 1, 60);
    const countKey = CAL(`nqcap:n:v1:${today}`);
    const n = (await readJson<number>(countKey)) ?? 0;
    if (n >= NQC_WRITES_PER_DAY) return;
    // Last writer wins (KV has no compare-and-set): merge onto the newest copy, and never write after a failed read.
    const raw = await kv.get(NQC_KV).catch(() => undefined);
    if (raw === undefined) return;
    let latest: CapDoc | null = null;
    try { const p = raw ? JSON.parse(raw) : null; latest = capDocOk(p) ? p : null; } catch { latest = null; } // corrupt: rewrite it
    if (!capsGrow(latest, local, keepFrom)) { nqcMemo = { at: Date.now(), m: latest }; await putJson(NQC_LOCAL, { m: latest }, 60); return; }
    const merged = mergeCapDocs(latest, local, keepFrom);
    try { await kv.put(NQC_KV, JSON.stringify(merged), { expirationTtl: NQC_KV_TTL }); } catch { return; }
    nqcMemo = { at: Date.now(), m: merged };
    await Promise.all([putJson(countKey, n + 1, 86400), putJson(NQC_LOCAL, { m: merged }, 60)]);
  })().catch(() => {}).finally(() => { nqcOffering = false; }));
}

/** 0177 bounce 1: a day as the cache has it before any upstream call: the committed settled copy (0148 bounce 1: no
 *  cache read, no upstream call), else this colo's day entry (`hit` undefined: a miss, or a read the invocation's
 *  subrequest budget refused, which is the same thing to the read that follows). */
type DayProbe = { settled: EarningsEvent[] } | { hit: Response | undefined };
async function probeDay(d: string, fresh?: boolean): Promise<DayProbe> {
  const settled = await settledDay(d, fresh);
  if (settled) return { settled };
  return { hit: await caches.default.match(CAL_DAY(d)).catch(() => undefined) };
}
const isCold = (p: DayProbe) => !("settled" in p) && !p.hit;
/** 0177 bounce 1: what refused a day, in the response (`causes`), so a critique can tell a cause from a guess. */
function failCause(reason: unknown): string {
  if (reason instanceof Unconfirmed) return "unconfirmed";
  if (overBudget(reason)) return "subrequests";
  const m = /^finnhub\.io (\d+)/.exec(String((reason as Error)?.message ?? ""));
  return m ? `feed ${m[1]}` : "error";
}

/**
 * One week's days. Cached days come straight from the cache; the rest come from ONE Finnhub range call
 * (not one per day), so paging months ahead stays far under the free tier's ~60 calls/min. That burst of
 * per-day calls is what left months past February empty. A truncated range falls back to per-day calls,
 * and any failure falls back to the last good copy (kept 7 days).
 */
async function calendarWeek(days: string[], env: Env, ctx: ExecutionContext, health: { failed: boolean; fills?: number; fresh?: boolean; reads?: RangeReads } = { failed: false }, pre?: DayProbe[]): Promise<PromiseSettledResult<EarningsEvent[]>[]> {
  const today = iso(todayNY());
  const out: PromiseSettledResult<EarningsEvent[]>[] = new Array(days.length);
  const missing: number[] = [];
  const unasked: number[] = [];
  await Promise.all(days.map(async (d, i) => {
    // 0177 bounce 1: `calendar` already probed the day (one read, not two).
    const p = pre?.[i] ?? (await probeDay(d, health.fresh));
    if ("settled" in p) { out[i] = { status: "fulfilled", value: p.settled }; return; }
    const hit = p.hit;
    if (hit?.headers.get(GONE_HEADER)) {
      // 0148: an older build's verdict never asked Nasdaq; this one goes through the fill (no Finnhub call).
      if (hit.headers.get(NQ_GONE_HEADER)) out[i] = { status: "rejected", reason: new FeedGone(d) };
      else unasked.push(i);
      return;
    }
    if (!hit) { missing.push(i); return; }
    const value = (await hit.json()) as EarningsEvent[];
    // 0133: an empty finished day nobody confirmed (an older build cached a short answer) is not a quiet day: its last
    // good copy, else a fresh read.
    if (!value.length && mustHaveRows(d, today) && !hit.headers.get(QUIET_HEADER)) {
      const kept = await staleRows(d);
      if (kept.length) { putDay(d, kept, today, ctx, Math.min(calTtl(d, today), CAL_TTL_RECHECK)); out[i] = { status: "fulfilled", value: kept }; }
      else missing.push(i);
      return;
    }
    out[i] = { status: "fulfilled", value };
  }));
  if (unasked.length) await Promise.all(unasked.map((i) => fillGone(days[i], today, ctx, calTtl(days[i], today), health).then((v) => { out[i] = v; })));
  if (!missing.length) return out;
  const from = days[Math.min(...missing)], to = days[Math.max(...missing)];
  const sized = await nasdaqCaps(missing.map((i) => days[i]), today, env, ctx, health.reads).catch(() => ({ caps: {} as NqCaps, complete: false }));
  const ttl = (d: string) => (sized.complete || !windowDays(today).includes(d) ? calTtl(d, today) : Math.min(CAL_TTL_UNSIZED, calTtl(d, today)));
  let byDay: Map<string, EarningsEvent[]> | null = null;
  let gone = new Set<string>();
  /** 0133: the days the range answer had any row for (tracked or not). */
  let listed = new Set<string>();
  let rangeError: unknown = null;
  try {
    const data = await getJson<{ earningsCalendar: any[] }>(`${FH}/calendar/earnings?from=${from}&to=${to}&token=${env.FINNHUB_API_KEY}`);
    const rows = data.earningsCalendar ?? [];
    if (rows.length < RANGE_CAP || from === to) {
      byDay = new Map();
      for (const e of toEvents(rows, sized.caps, today)) (byDay.get(e.d) ?? byDay.set(e.d, []).get(e.d)!).push(e);
      // 0118: a past trading day with no feed row at all has been dropped by the feed (about a month of history).
      gone = new Set(feedGoneDays(missing.map((i) => days[i]), rows.map((r: any) => String(r.date)), today));
      listed = new Set(rows.map((r: any) => String(r.date)));
    }
  } catch (e) {
    // A failed range call (429 after retries, upstream down) must not fan out into per-day retries:
    // that only deepens the rate limit. Go straight to the last good copy.
    rangeError = e;
    health.failed = true;
  }
  let confirms = 0;
  /** `load` says whether the feed listed any row for the day (0133, small companies included): a listed day's answer
   *  stands; an unlisted, empty finished day is read again with the day's own call. */
  const reread = (d: string) => fetchCalendarDay(d, env, sized.caps, today);
  const settle = async (i: number, load: () => Promise<{ rows: EarningsEvent[]; listed: boolean }>) => {
    const d = days[i];
    try {
      const got = await load();
      let raw = got.rows;
      // 0133: a finished trading day with no rows (the range answer skipped Nov 4–5 at VIE) is a failure until shown
      // otherwise: its last good copy if that has rows, else (when the feed listed nothing that day) one day call.
      // Empty after that is a quiet day.
      if (!raw.length && mustHaveRows(d, today)) {
        const kept = await staleRows(d);
        if (kept.length) {
          putDay(d, kept, today, ctx, Math.min(ttl(d), CAL_TTL_RECHECK));
          out[i] = { status: "fulfilled", value: kept };
          return;
        }
        if (!got.listed) {
          if (health.failed || confirms >= QUIET_CONFIRM_MAX) throw new Unconfirmed(d);
          confirms++;
          raw = await reread(d);
        }
      }
      const ev = await preReportDay(d, raw, today, ctx, health.reads?.gate);
      putDay(d, ev, today, ctx, ttl(d));
      out[i] = { status: "fulfilled", value: ev };
    } catch (reason) {
      if (reason instanceof FeedGone) return settleGone(i); // not an upstream failure (0118)
      if (!(reason instanceof Unconfirmed)) health.failed = true;
      // 0133: an empty copy is no fallback for a finished trading day.
      const kept = await staleCopy(d);
      out[i] = kept && (kept.length || !mustHaveRows(d, today)) ? { status: "fulfilled", value: kept } : { status: "rejected", reason };
    }
  };
  const settleGone = async (i: number) => { out[i] = await fillGone(days[i], today, ctx, ttl(days[i]), health); };
  if (rangeError) {
    await Promise.all(missing.map((i) => settle(i, () => Promise.reject(rangeError))));
  } else if (byDay) {
    const m = byDay;
    await Promise.all(missing.map((i) => (gone.has(days[i]) ? settleGone(i) : settle(i, async () => ({ rows: m.get(days[i]) ?? [], listed: listed.has(days[i]) })))));
  } else {
    // Truncated busy week: day by day, at most 2 in flight (3 weeks in parallel stays ≤ 6 calls at once).
    // 0118 review: a day call that finds the day dropped goes the same way as the range call's dropped days.
    await pool(missing, 2, (i) => settle(i, () => fetchCalendarDayListed(days[i], env, sized.caps, today)));
  }
  return out;
}

/**
 * 0118: a dropped day is served from its last good copy if this colo has one, never as an empty (quiet) day.
 * 0148: else from Nasdaq's per-date calendar (kept like the last good copy, so every colo converges on the same rows).
 * "Dropped" only when Nasdaq can't give the day either; a fill this colo couldn't make yet is a retryable failure.
 */
async function fillGone(d: string, today: string, ctx: ExecutionContext, ttl: number, budget: { fills?: number }): Promise<PromiseSettledResult<EarningsEvent[]>> {
  const rows = await staleRows(d);
  if (rows.length) { putDay(d, rows, today, ctx, ttl); return { status: "fulfilled", value: rows }; }
  try {
    const filled = await nasdaqFill(d, today, budget);
    if (filled) { putDay(d, filled, today, ctx, ttl); return { status: "fulfilled", value: filled }; }
  } catch (reason) {
    putGone(d, today, ctx, false);
    return { status: "rejected", reason };
  }
  putGone(d, today, ctx);
  return { status: "rejected", reason: new FeedGone(d) };
}

/** A single day (the share-card and brief paths), through the same cache and fallbacks. */
async function calendarDay(day: string, env: Env, ctx: ExecutionContext): Promise<EarningsEvent[]> {
  const [r] = await calendarWeek([day], env, ctx);
  if (r.status === "fulfilled") return r.value;
  throw r.reason;
}

// ── 0072: past rows with no figures, settled against the company's own report history ──
/** The same cache entry the ticker sheet reads (`buildTicker`), so a symbol costs one Nasdaq call per 12 h either way. */
const NQ_SURPRISE_TTL = 43200;
const nqSurpriseReq = (s: string) => CAL(`nq:surprise:${s}`);
const nqSurpriseFail = (s: string) => CAL(`nq:surprise:fail:v1:${s}`);
/** At most this many symbols are fetched fresh per request (pooled, short timeout); the rest wait for a later read. */
const PAST_FETCH_MAX = 8;
/** 0103: ADRs whose row the memo hasn't settled are fetched ahead of the rest (others take leftover slots). There are
 *  only eight names in ADS_SHARES, and each is fetched once per 12 h, then remembered (no cap by count: a busy week
 *  must not leave the fifth ADR unchecked, the 0103 bounce). */
const ADS_FETCH_MAX = 8;
/** 0103: remembered ADS decisions (one small document per colo), kept as long as a past row is checked. */
const ADS_MEMO = CAL("cal:ads:v1");
const ADS_MEMO_TTL = PAST_LOOKBACK_DAYS * 86400;
const readAdsMemo = async (): Promise<AdsMemo> => (await readJson<AdsMemo>(ADS_MEMO)) ?? {};
/** Read-merge-write (LESSONS 2026-11-05): another request's newer entries survive. */
function commitAdsMemo(ctx: ExecutionContext, seen: AdsMemo, updates: AdsMemo, today: string) {
  if (!Object.keys(updates).length) return;
  ctx.waitUntil((async () => {
    // The copy this request read counts too, so a failed re-read never writes back fewer entries than it saw.
    const latest = await readJson<AdsMemo>(ADS_MEMO);
    await putJson(ADS_MEMO, mergeAdsMemo({ ...seen, ...(latest ?? {}) }, updates, addDays(today, -PAST_LOOKBACK_DAYS)), ADS_MEMO_TTL);
  })().catch(() => {}));
}
/** 0076: neighbouring symbols checked per request for a past row moving into the range (one cache read each). */
const MOVE_IN_MAX = 4;
/** 0080: neighbouring rows with suspect figures checked per request (cache only). */
const PAD_FIGURES_MAX = 3;

/**
 * Fill a past row's figures from Nasdaq when the company did report (AMCR, ATO), flag it `od` when it didn't
 * (NIO). Never fails the calendar: a symbol whose history can't be read keeps its row as it was.
 * `fetchFresh: false` (share cards) reads the cache only.
 */
/** 0103: a past ADR row with both figures in the company's currency, within the lookback. */
const adsRowToCheck = (e: EarningsEvent, today: string) =>
  e.s in ADS_SHARES && e.eA != null && e.eE != null && e.ec !== "USD" && e.d < today && e.d >= addDays(today, -PAST_LOOKBACK_DAYS);

/** 0103: the row on the ADS basis when Nasdaq's dollar pair for the same report (±3 days) says so, at the universe's
 *  refreshed rate (the basis is a 2–8× question, so the day's rate doesn't matter). No pair or rate: unchanged.
 *  `sure`: Nasdaq dates the report on this very day and both its figures are in, so the decision is remembered. A
 *  twin a day off is never remembered (review of #188): restored, it would show the report on the wrong day. */
function adsRow(e: EarningsEvent, reports: NqReport[] | null): { row: EarningsEvent; sure: boolean } {
  const nq = reports?.find((r) => Math.abs(daysApart(r.date, e.d)) <= 3);
  const usdPer = USD_PER[e.ec ?? (U[e.s] as { ec?: string } | undefined)?.ec ?? ""];
  if (!nq || !usdPer) return { row: e, sure: false };
  const sure = nq.date === e.d && nq.eps != null && nq.est != null;
  const row = onAdsBasis(e.s, e, nq, 1 / usdPer);
  // 0041: Nasdaq dates the report on this very day, so a neighbouring twin (another basis, another day) never outranks it.
  return { row: nq.date === e.d && !row.nd ? { ...row, nd: 1 } : row, sure };
}
/** Dollars per unit of each currency, from any universe entry refreshed in it (JD's and LI's CNY rate serves BIDU too). */
const USD_PER: Record<string, number> = Object.fromEntries(Object.values(U as Record<string, { fx?: number; mcCur?: string }>)
  .filter((v) => v.mcCur && v.fx && v.fx > 0).map((v) => [v.mcCur as string, v.fx as number]));

/** 0080's phantom check, else 0119's move to the day the history dates the report (the same history read). */
const figuresRow = (e: EarningsEvent, reports: NqReport[] | null, today: string) => {
  const out = settleFiguresRow(e, reports, today);
  return out === e ? reportDayRow(e, reports) : out;
};

async function settlePast(events: EarningsEvent[], today: string, ctx: ExecutionContext, fetchFresh = true, figuresMax = FIGURES_CHECK_MAX, memo?: AdsMemo, hist?: Map<string, boolean>): Promise<EarningsEvent[]> {
  // 0080: plus up to `figuresMax` suspect rows with figures (`nx`), biggest first, so the reads stay bounded.
  const suspects = new Set([...new Set(events.filter((e) => needsFiguresCheck(e, today)).map((e) => e.s))]
    .sort((x, y) => (U[y]?.mc ?? 0) - (U[x]?.mc ?? 0) || cmp(x, y)).slice(0, figuresMax));
  // 0103: ADRs with a past row with figures, so a per-share row can be put on the ADS basis (at most the eight names
  // in ADS_SHARES). A row the memo already settled (same figures as given) needs no history read.
  const adsRows = events.filter((e) => adsRowToCheck(e, today));
  const ads = adsRows.length ? memo ?? (await readAdsMemo()) : {};
  const adrs = new Set(adsRows.filter((e) => !fromAdsMemo(e, ads)).map((e) => e.s));
  const syms = [...new Set([...events.filter((e) => needsPastCheck(e, today)).map((e) => e.s), ...suspects, ...adrs])];
  if (!syms.length && !adsRows.length) return events;
  const reports = new Map<string, ReturnType<typeof nqReports> | null>();
  const misses: string[] = [];
  await Promise.all(syms.map(async (s) => {
    const hit = await readJson<any>(nqSurpriseReq(s));
    if (hit) reports.set(s, nqReports(hit)); else misses.push(s);
  }));
  if (fetchFresh && misses.length) {
    // A symbol whose read failed lately isn't asked again for 15 minutes: a Nasdaq outage must not cost 12 calls a read.
    const failed = await Promise.all(misses.map((s) => readJson<number>(nqSurpriseFail(s))));
    const ok = misses.filter((_, i) => failed[i] == null);
    // 0129: a failure remembered for a symbol is Nasdaq's answer (quiet); a read that never answered stays loud.
    misses.forEach((s, i) => { if (failed[i] != null) hist?.set(s, false); });
    // 0103: up to ADS_FETCH_MAX ADRs go first (cached 12 h, about one call per name per colo); the rest share what is left.
    const adrFirst = ok.filter((s) => adrs.has(s)).slice(0, ADS_FETCH_MAX);
    const take = [...adrFirst, ...ok.filter((s) => !adrFirst.includes(s))].slice(0, PAST_FETCH_MAX);
    // One try each, no 429 retries (as fetchNasdaqDay): a second opinion must never spend the request's subrequests.
    const got = await pool(take, 4, (s) => nqCall(async () => {
      const r = await fetch(`https://api.nasdaq.com/api/company/${s}/earnings-surprise`, { headers: UA, signal: AbortSignal.timeout(2500) } as RequestInit);
      if (!r.ok) throw new Error(`api.nasdaq.com ${r.status}`);
      return (await r.json()) as any;
    }));
    got.forEach((r, i) => {
      if (r.status !== "fulfilled" || !r.value || typeof r.value !== "object") {
        if (r.status === "rejected" && nasdaqAnswered(r.reason)) hist?.set(take[i], false);
        ctx.waitUntil(putJson(nqSurpriseFail(take[i]), 1, nqFailTtl(r.status === "rejected" ? r.reason : null)).catch(() => {}));
        return;
      }
      reports.set(take[i], nqReports(r.value));
      // No table (a symbol Nasdaq doesn't cover) is an answer too, but kept an hour, not twelve.
      const ttl = r.value.data ? NQ_SURPRISE_TTL : 3600;
      ctx.waitUntil(caches.default.put(nqSurpriseReq(take[i]), new Response(JSON.stringify(r.value), { headers: { "Cache-Control": `public, max-age=${ttl}`, "Content-Type": "application/json" } })).catch(() => {}));
    });
  }
  // Nasdaq's figures are dollars: fill only rows whose figures are dollars too (untracked rows are shown in dollars).
  for (const s of reports.keys()) hist?.set(s, true); // 0129: the history answered
  const usd = dollarFigures;
  const learned: AdsMemo = {};
  const settled = events.map((e) => {
    let out = needsPastCheck(e, today) ? settlePastRow(e, reports.get(e.s) ?? null, usd(e.s), today)
      : suspects.has(e.s) && needsFiguresCheck(e, today) ? figuresRow(e, reports.get(e.s) ?? null, today)
      : e;
    // 0103: after the suspect check too, so a surviving `nx` row is on the same basis as the sheet.
    if (adsRowToCheck(out, today)) {
      const known = fromAdsMemo(out, ads);
      if (known) out = known;
      else if (adrs.has(out.s)) {
        const { row, sure } = adsRow(out, reports.get(out.s) ?? null);
        const m = sure ? adsMemoEntry(out, row) : null;
        if (m) learned[adsMemoKey(out.s, out.d)] = m;
        out = row;
      }
    }
    if (out.nx == null) return out;
    const { nx: _nx, ...rest } = out; // the day caches keep `nx` for the sheet; responses don't need it
    return rest;
  });
  if (Object.keys(learned).length) {
    if (fetchFresh) commitAdsMemo(ctx, { ...ads }, learned, today);
    Object.assign(ads, learned); // this request's restore step sees them too
  }
  return settled;
}

/**
 * 0041: one report, one row, the same answer whatever range is asked for. A report's twin can sit just outside the
 * range (a Friday report with a stale Monday twin across a week edge, or the share title's single day), so the
 * neighbouring SAME_REPORT_DAYS are read from the cache only (no upstream calls), given the same overrides and past
 * check (cache only), collapsed with the range's rows, and dropped again. A cold neighbour is simply not compared.
 * Call after settlePast: its `nd` mark decides between twins.
 */
async function oneRowInRange(fixed: EarningsEvent[], from: string, to: string, today: string, ctx: ExecutionContext, memo?: AdsMemo, seen?: { rows?: EarningsEvent[] }): Promise<EarningsEvent[]> {
  const inRange = (e: EarningsEvent) => e.d >= from && e.d <= to;
  const syms = new Set(fixed.filter(inRange).map((e) => e.s));
  // 0076: a past row may have moved out (dropped below) or may move in from a neighbour: MOVE_MAX_DAYS ≤ SAME_REPORT_DAYS,
  // so the same neighbour read covers it, with no extra days.
  const padFrom = addDays(from, -SAME_REPORT_DAYS), padTo = addDays(to, SAME_REPORT_DAYS);
  const days: string[] = [];
  for (let d = padFrom; d <= padTo; d = addDays(d, 1)) {
    const wd = new Date(d + "T12:00:00Z").getUTCDay();
    if ((d < from || d > to) && wd !== 0 && wd !== 6) days.push(d);
  }
  const pastPad = padFrom < today;
  if (!syms.size && !pastPad) return fixed.filter(inRange);
  const read = async (d: string) => {
    return (await cachedDayRows(d)) ?? [];
  };
  const all = (await Promise.all(days.map(read))).flat();
  if (seen) seen.rows = all; // 0112: the same neighbours, for leadInRange (no second read)
  // A neighbour's row counts if it's a twin of a row here, or (0076) a past row with no figures that may move here.
  // Those cost one cache read each in settlePast, so at most MOVE_IN_MAX symbols, biggest first. 0119: plus, in
  // their own slots (so they never crowd 0076's out), up to PAD_FIGURES_MAX suspects with figures (`nx`), which may
  // move here too (cache only: the pad's settlePast reads no more of them than that).
  const bySize = (list: string[]) => list.sort((x, y) => (U[y]?.mc ?? 0) - (U[x]?.mc ?? 0));
  const lone = bySize([...new Set(all.filter((e) => !syms.has(e.s) && needsPastCheck(e, today)).map((e) => e.s))]).slice(0, MOVE_IN_MAX);
  const figured = bySize([...new Set(all.filter((e) => !syms.has(e.s) && !lone.includes(e.s) && needsFiguresCheck(e, today)).map((e) => e.s))]).slice(0, PAD_FIGURES_MAX);
  const movers = new Set([...lone, ...figured]);
  const raw = all.filter((e) => syms.has(e.s) || movers.has(e.s));
  if (!raw.length) return oneReportOneRow(fixed.filter(inRange));
  const applied = flagClosed(withoutListed(applyToEvents(raw, OVERRIDES, padFrom, padTo, today, (s) => s in U), FISCAL, today));
  // 0085: a company-dated row here whose feed row sits on a neighbouring day was rebuilt without estimates; the same
  // override applied to the neighbours carries them (cache only, so a cold neighbour leaves "—").
  fixed = carryEstimates(fixed, applied.filter(inRange));
  let pad = applied.filter((e) => !inRange(e));
  // 0080: a neighbouring twin with phantom figures would outrank this range's row, so suspects are settled here too
  // (cache only, fewer of them).
  if (pad.length && pastPad) pad = await settlePast(pad, today, ctx, false, PAD_FIGURES_MAX, memo).catch(() => pad);
  // Keep the twins of rows here and the rows that moved here; the rest only rode along to be checked.
  pad = pad.filter((e) => inRange(e) || syms.has(e.s));
  if (!pad.length) return oneReportOneRow(fixed.filter(inRange));
  return oneReportOneRow([...fixed, ...pad]).filter(inRange);
}

/**
 * 0112: the rows a neighbouring day's feed row contributes to this range through 0099's move (`leadIns`). Only
 * companies Nasdaq (or a remembered contest, 0083) lists here with a session, that have no row here and no company
 * date, are looked for, in the SAME_REPORT_DAYS neighbours `oneRowInRange` already read (`neighbours`; read here,
 * cache only, when it didn't) plus the 0024 supplement's rows, so every row `leadRows` drops from its feed day's range
 * can be found from Nasdaq's. A cold neighbour adds nothing: that day's one-day read is then what it was before 0112.
 */
async function leadInRange(fixed: EarningsEvent[], from: string, to: string, today: string, w: NqWindow | null, memos: XMemos | null, neighbours: EarningsEvent[] | undefined, supp: SuppDoc | null): Promise<EarningsEvent[]> {
  const have = new Set(fixed.map((e) => e.s));
  const live = activeOverrides(OVERRIDES, today);
  const here = (d: string, h: string | undefined) => d >= from && d <= to && d >= today && (h === "bmo" || h === "amc");
  const want = new Set<string>();
  for (const [s, list] of Object.entries(w?.idx ?? {})) if (!have.has(s) && !(s in live) && list.some((l) => here(l.d, l.h))) want.add(s);
  for (const [s, m] of Object.entries(memos ?? {})) if (!have.has(s) && !(s in live) && here(m.xd, m.xh)) want.add(s);
  if (!want.size) return fixed;
  const padFrom = addDays(from, -SAME_REPORT_DAYS), padTo = addDays(to, SAME_REPORT_DAYS);
  let rows = neighbours;
  if (!rows) {
    const days: string[] = [];
    for (let d = padFrom; d <= padTo; d = addDays(d, 1)) {
      const wd = new Date(d + "T12:00:00Z").getUTCDay();
      if ((d < from || d > to) && wd !== 0 && wd !== 6) days.push(d);
    }
    const read = async (d: string) => {
      return (await cachedDayRows(d)) ?? [];
    };
    rows = (await Promise.all(days.map(read))).flat();
  }
  // Feed days still ahead only, as in leadRows (a passed one stays with the past check, 0072/0076).
  const out = (e: EarningsEvent) => want.has(e.s) && e.d >= today && (e.d < from || e.d > to);
  let cand = rows.filter(out);
  const feedSyms = new Set(cand.map((e) => e.s));
  if (supp) cand = cand.concat(mergeSupplement([], supp, padFrom, padTo, () => true).filter((e) => out(e) && !feedSyms.has(e.s)));
  if (!cand.length) return fixed;
  const flagged = flagClosed(cand);
  const checked = applyMemos(w ? crossCheck(flagged, w) : flagged, memos, today, w);
  const ins = leadIns(fixed, checked, from, to, today);
  return ins.length ? [...fixed, ...ins] : fixed;
}

/**
 * 0128: symbol → the estimate its latest full sheet showed for its company-dated report (`sheetEstimateOf`). The sheet
 * writes it (only on change); the calendar reads it once per request, and only when a company-dated row is still bare,
 * so it costs no upstream call. Bounce 1: the per-colo copy alone filled the row only where that colo had built the
 * sheet (HEL yes, ARN/SEA no), so the document lives in KV (the 0083/0111 pattern) and every colo reads the same one.
 * The per-colo copy stays as the fallback when KV is unreachable.
 */
const SHEET_EST = CAL("sheet:est:v1");
const SHEET_EST_TTL = (SHEET_ESTIMATE_KEEP_DAYS + 7) * 86400;
const SEST_KV = "sest:v1";
/** Per-colo copy of the KV document (60 s) in front of KV, so a busy colo reads KV about once a minute. */
const SEST_LOCAL = CAL("sest:local:v1");
/** At most this many KV writes per colo per day (the namespace is shared with the support inbox and the 0083/0111 memos;
 *  KV's free tier is 1,000 writes a day). A write happens only when a sheet's answer changes. */
const SEST_WRITES_PER_DAY = 10;
const sestDoc = (v: unknown): SheetEstimates | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as SheetEstimates) : null);

/** The shared document, or null when KV is unbound, unreadable or holds none yet (the colo's copy then stands alone). */
async function readSharedEstimates(env: Env, ctx: ExecutionContext): Promise<SheetEstimates | null> {
  if (!env.SUPPORT) return null;
  const local = await readJson<{ m: SheetEstimates | null }>(SEST_LOCAL);
  if (local) return sestDoc(local.m);
  try {
    const v = await env.SUPPORT.get(SEST_KV, { cacheTtl: 60 });
    const m = v ? sestDoc(JSON.parse(v)) : null;
    ctx.waitUntil(putJson(SEST_LOCAL, { m }, 60));
    return m;
  } catch { return null; }
}
/** What the calendar fills from: per symbol, the newer reading of KV's document and this colo's own. */
async function sheetEstimates(env: Env, ctx: ExecutionContext): Promise<SheetEstimates | null> {
  const [shared, local] = await Promise.all([readSharedEstimates(env, ctx), readJson<SheetEstimates>(SHEET_EST)]);
  return newestEstimates(shared, local);
}

function rememberSheetEstimate(env: Env, symbol: string, next: TickerResponse["next"], today: string, ctx: ExecutionContext, readAt?: number): void {
  const entry = sheetEstimateOf(next);
  // Only company-dated symbols can ever be in the document: every other sheet build costs nothing here.
  if (!entry && !(symbol in OVERRIDES)) return;
  // 0191 bounce 1: an unreached source is no answer about Nasdaq's consensus: a remembered one stays (same object: no write).
  // A feed estimate that went away is still recorded as gone (0128: the sheet shows "—", so must the calendar).
  const known = sheetEstimateKnown(next);
  const apply = (doc: SheetEstimates) => (!known && doc?.[symbol]?.src === "nq" ? doc : withSheetEstimate(doc, symbol, entry, today, next?.date, readAt));
  ctx.waitUntil((async () => {
    const doc = (await readJson<SheetEstimates>(SHEET_EST)) ?? {};
    const out = apply(doc);
    if (out !== doc) await putJson(SHEET_EST, out, SHEET_EST_TTL);
  })().catch(() => {}));
  const kv = env.SUPPORT;
  if (!kv) return;
  ctx.waitUntil((async () => {
    const seen = await readSharedEstimates(env, ctx);
    if (seen && apply(seen) === seen) return; // KV already says this (or holds a newer reading)
    const countKey = CAL(`sest:n:v1:${today}`);
    const n = (await readJson<number>(countKey)) ?? 0;
    if (n >= SEST_WRITES_PER_DAY) return;
    // Last writer wins (KV has no compare-and-set): apply this reading to the newest copy, so other symbols survive.
    const raw = await kv.get(SEST_KV).catch(() => undefined);
    if (raw === undefined) return; // a failed read never overwrites other colos' entries
    let latest: SheetEstimates = {};
    try { latest = (raw ? sestDoc(JSON.parse(raw)) : null) ?? {}; } catch { latest = {}; } // corrupt: rewrite it
    const merged = apply(latest);
    if (merged !== latest) {
      try { await kv.put(SEST_KV, JSON.stringify(merged), { expirationTtl: SHEET_EST_TTL }); } catch { return; }
      await putJson(countKey, n + 1, 86400);
    }
    await putJson(SEST_LOCAL, { m: merged }, 60);
  })().catch(() => {}));
}

/** 0135: the currency a calendar row's estimates are in when the row doesn't say (`ec`): the company's own. */
const estCur = (s: string): string => U[s]?.ec ?? "USD";
/** 0135: whether a company-announced date falls in the range (`applyToEvents` builds override rows only there). */
const hasOverrideIn = (from: string, to: string, today: string): boolean =>
  Object.values(activeOverrides(OVERRIDES, today)).some((o) => o.date >= from && o.date <= to);

/** 0198: which quiet re-read this is (the client's `_r`, 0026): 0 for a first read, a curl or an unfurl. */
const retryOf = (url: URL): number => { const n = Number(url.searchParams.get("_r") ?? 0); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
/** 0198: the client re-reads a partial answer twice (`retryDelay`); the read marked `_r=2` is its last. */
export const LOAD_RETRIES = 2;
const DAY_OF_LOAD = /^Couldn't load (\d{4}-\d{2}-\d{2}) —/;
/**
 * 0198: the days this read couldn't load that are still "loading", not failed: the feed refused them (not a day it has
 * dropped, 0118), no row of any kind sits on them (a copy, a company date, a supplement row), and a re-read is still
 * coming (`attempt` < LOAD_RETRIES). Exported for tests.
 */
export function loadingNotFailed(days: readonly string[], results: readonly PromiseSettledResult<unknown>[], rows: readonly EarningsEvent[], attempt: number): string[] {
  if (attempt >= LOAD_RETRIES) return [];
  const shown = new Set(rows.map((e) => e.d));
  return days.filter((d, i) => { const r = results[i]; return r?.status === "rejected" && !(r.reason instanceof FeedGone) && !shown.has(d); });
}

async function calendar(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const from = url.searchParams.get("from") ?? iso(new Date());
  const to = url.searchParams.get("to") ?? addDays(from, 34);
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 45; d = addDays(d, 1)) {
    const wd = new Date(d + "T12:00:00Z").getUTCDay();
    if (wd !== 0 && wd !== 6) days.push(d);
  }
  // Group by week (a Monday starts a new group): one upstream call per week at most.
  const weeks: string[][] = [];
  for (const d of days) {
    if (!weeks.length || new Date(d + "T12:00:00Z").getUTCDay() === 1) weeks.push([]);
    weeks[weeks.length - 1].push(d);
  }
  // 0154: the settle-days producer re-reads days that aren't final yet from the live copies, not from the file.
  // 0177: the weeks share one copy of the reads they'd otherwise each repeat (caps, fail flags, shared documents).
  const health = { failed: false, fresh: url.searchParams.get("settle") === "fresh", reads: newRangeReads() };
  // 0114 bounce 3: the cross-check's shared reads go first, before the week reads spend the invocation's 50
  // subrequests (Cache API and KV calls count): read late, they failed silently and the days read as unchecked.
  const today = iso(todayNY());
  const xRange = to >= today && from <= addDays(windowEnd(today), XCHECK_REACH);
  const inRange = (d: string) => d >= from && d <= to;
  // Awaited before the week reads start (review: a KV miss issued later still lost out to their bursts). Reads only, a
  // handful of calls: a fetch here (bounded wait, plus its writes) took the budget the week reads need, and a cold
  // colo's week came back "Couldn't load" (live, 10:30 UTC 2026-11-27). The fill for a day no colo has runs after
  // the response instead (below).
  // 0135: the sheets' estimates are read up front too (most reads in a report season have a company-dated row in range),
  // so the week reads can't spend the budget first; a range with no company date in it reads nothing.
  // Awaited before the week reads (self-review: a KV get issued after them could be refused and drop the fill silently).
  // 0177 bounce 1: but only on a warm read. Every day is probed first (the read the week makes anyway). When a day isn't
  // cached, the week goes first: its range call and its day writes are what warm this colo, and behind the shared reads
  // (5 KV documents at 3 calls each whenever their 60 s copies lapse, 15 cap reads when the share is past 6 h) they came
  // past the 50th subrequest. The writes were refused, so the colo never warmed, and every read went back to the feed;
  // a read whose range call was refused too said "Couldn't load" for the whole week, with no copy to fall back on
  // (production, Dec 19: Jan 11–15 read 15, 6, 15, 15, 6, 15 rows, the 6s on the reads whose memos had lapsed). The
  // shared reads then come after, and the answer says `warming`, so the client reads again, warm, in a few seconds.
  const probes = await Promise.all(days.map((d) => probeDay(d, health.fresh)));
  const coldFirst = probes.some(isCold);
  let openGate = () => {};
  health.reads.gate = new Promise<void>((ok) => { openGate = ok; });
  const runWeeks = () => pool(weeks, 3, (wk) => { const at = days.indexOf(wk[0]); return calendarWeek(wk, env, ctx, health, probes.slice(at, at + wk.length)); }).finally(() => openGate());
  // The window share sizes the week's caps (0177): read once, ahead of the week, as the shared reads would have.
  // The sheets' estimates and the past days' Nasdaq copies (a few reads, only when company-dated rows are in range) stay
  // ahead of the week either way: read late, they leave those rows bare or "didn't load" (0135, 0143), and no re-read
  // marks those as checking.
  const sestP = hasOverrideIn(from, to, today) ? sheetEstimates(env, ctx).catch(() => null) : Promise.resolve(null);
  // 0143: and the cached Nasdaq copies of the past days company-dated rows sit on, for the same reason.
  const movedP = readMovedDays(from, to, today, ctx).catch(() => new Map<string, MovedDay>());
  // So are the contest memos and session leads (one read each while their 60 s copies hold, 3 when they lapse): read
  // ahead of the week too. Only the window's own day reads wait, and a refusal there is the "still checking" path (0061).
  const none = { m: null, ok: false };
  const memosP = xRange ? readMemosOk(env).catch(() => none) : Promise.resolve(none);
  const leadsP = xRange ? readLeadsOk(env).catch(() => none) : Promise.resolve(none);
  if (coldFirst && env.SUPPORT) windowSharedOnce(env, health.reads).catch(() => null);
  if (coldFirst) await Promise.all([sestP, movedP, memosP, leadsP]);
  const weeksFirst = coldFirst ? await runWeeks() : null;
  const [w, memosRead, leadsRead, sest, moved] = xRange
    ? await Promise.all([nasdaqWindow(today, ctx, false, inRange, env, health.reads).catch(() => null), memosP, leadsP, sestP, movedP])
    : [null, none, none, await sestP, await movedP];
  const memos = memosRead.m, leads = leadsRead.m;
  const perWeek = weeksFirst ?? (await runWeeks());
  const results = perWeek.flatMap((r, wi) => (r.status === "fulfilled" ? r.value : weeks[wi].map(() => ({ status: "rejected", reason: r.reason }) as PromiseSettledResult<EarningsEvent[]>)));
  const warnings: string[] = [];
  const causes: Record<string, string> = {};
  let events: EarningsEvent[] = [];
  const loaded = new Set<string>();
  results.forEach((r, i) => {
    if (r.status === "fulfilled") { events.push(...r.value); loaded.add(days[i]); return; }
    if (r.reason instanceof FeedGone) { warnings.push(goneWarning(days[i])); return; }
    warnings.push(`Couldn't load ${days[i]} — showing the rest.`);
    causes[days[i]] = failCause(r.reason);
  });
  // The days this read found cold and loaded anyway: the client asks once more, quietly (`retryDelay`).
  const warming = coldFirst ? days.filter((d, i) => isCold(probes[i]) && loaded.has(d)) : [];
  let pending = 0;
  let suppDoc: SuppDoc | null = null;
  const reach = suppReach(from, to, today);
  if (reach) {
    // After the range calls, never alongside them; and no new calls at all if any upstream call failed,
    // even one a stale copy covered (0024: a rate limit must not become more calls).
    // 0118: a day the feed has dropped isn't a failure (no rate limit behind it), so it doesn't stop the supplement.
    // 0134: an older range ("read") merges the past rows the document keeps, with no `symbol=` call.
    const doc = await supplement(env, ctx, today, reach === "refresh" && !health.failed && warnings.every(isGoneWarning));
    suppDoc = doc;
    events = mergeSupplement(events, doc, from, to, (d) => loaded.has(d), today);
    // Not fetched yet here (a cold cache): count them so an absent row never reads as "doesn't report".
    // A progress count, not a warning (0047): nothing failed, so the client mustn't say "busy" or retry.
    pending = unfetched(doc, SUPP_SYMBOLS);
  }
  let fixed = flagClosed(withoutListed(applyToEvents(events, OVERRIDES, from, to, today, (s) => s in U), FISCAL, today));
  const unreadFigures = new Map<string, boolean>();
  if (from < today) fixed = await preReportMoved(fixed, today, ctx, true, unreadFigures, moved).catch(() => fixed);
  // 0103: remembered ADS decisions, read once for the range and its neighbours (only when it reaches checked days).
  const adsMemo = from < today && to >= addDays(today, -PAST_LOOKBACK_DAYS) ? await readAdsMemo() : undefined;
  const histRead = new Map<string, boolean>();
  if (from < today) fixed = await settlePast(fixed, today, ctx, true, FIGURES_CHECK_MAX, adsMemo, histRead).catch(() => fixed);
  // 0129: a row whose report history answered (with or without its report) has Nasdaq's word; one Nasdaq refused
  // (an error, a remembered failure) is marked quietly. Only a row neither source answered for warns.
  for (const [k, loud] of [...unreadFigures]) {
    const h = histRead.get(k.slice(0, k.indexOf("|")));
    if (h === true) unreadFigures.delete(k); else if (h === false && loud) unreadFigures.set(k, false);
  }
  // 0041: one report, one row (after the past check, whose `nd` mark picks the twin that happened).
  const near: { rows?: EarningsEvent[] } = {};
  fixed = await oneRowInRange(fixed, from, to, today, ctx, adsMemo, near).catch(() => oneReportOneRow(fixed.filter((e) => e.d >= from && e.d <= to)));
  // 0128: a company-dated row still bare after the neighbour read shows the estimate its sheet showed (no upstream call).
  // Bounce 1: per symbol, the newer reading of the document every colo shares (KV) and this colo's own copy.
  // 0135: any company-dated row still waiting for figures shows the sheet's estimate, in its own currency (TD, BNS).
  if (hasOpenOverrideRow(fixed)) fixed = fillFromSheets(fixed, sest ?? (await sheetEstimates(env, ctx).catch(() => null)), estCur);
  // 0243: a company-dated row still bare takes a dated seed for its day (`ez`), as its sheet does.
  if (hasOpenOverrideRow(fixed)) fixed = fillFromSeeds(fixed, EST_BUNDLE, today, estCur);
  // 0103: a report Nasdaq confirmed is never missing because the feed (or the supplement) dropped it this time.
  if (adsMemo) fixed = restoreAdsReports(fixed, adsMemo, from, to, (d) => loaded.has(d));
  // 0015: only ranges that reach the next 14 days (or a month past them, for a projected date Nasdaq lists sooner).
  // A Nasdaq failure leaves the events as Finnhub has them. It isn't a calendar failure, so it's not a warning:
  // warnings make the client say "busy" and retry (0047). `unchecked` counts the days that couldn't be compared.
  let unchecked = 0;
  let uncheckedDays: string[] = [];
  // 0207: days whose Nasdaq answer is still to come: a blank row there waits for it rather than take the filed habit.
  let heldDays = new Set<string>();
  let fill = false;
  if (xRange) {
    if (w) fixed = crossCheck(fixed, w);
    // 0083: what this read found is remembered for every colo (real evidence only), and a cold or partial read
    // gets the contests another read saw, so a flagged row stays flagged.
    // 0114: a read with a stale day neither writes nor clears memos (24 h old listings aren't current evidence).
    if (!w?.stale?.length) rememberContests(env, ctx, memos, contestsIn(fixed, windowCovered(w, today)), today);
    fixed = applyMemos(fixed, memos, today, w);
    // 0099: a timeless projection Nasdaq lists on another day with a session sits on Nasdaq's day, still unconfirmed.
    fixed = leadRows(fixed, from, to, today);
    // 0112: and a neighbouring day's row that Nasdaq's day here leads onto this range (cache only), so a one-day read
    // lists what every wider range does.
    fixed = await leadInRange(fixed, from, to, today, w, memos, near.rows, suppDoc).catch(() => fixed);
    // 0104: a session the sheet settled (Nasdaq's, backed by every recent report) reads the same on the calendar.
    fixed = applyLeads(fixed, leads, today);
    unchecked = windowDays(today).length - (w?.loaded.length ?? 0);
    // 0061: the days on screen that haven't been compared yet, so the client says "still checking" and asks again,
    // instead of showing a cold read as if it had been checked.
    const done = new Set(w?.loaded ?? []);
    uncheckedDays = windowDays(today).filter((d) => inRange(d) && !done.has(d));
    // 0114 bounce 1: on a day that couldn't be checked, a feed session with no Nasdaq evidence (no contest, no
    // remembered one, no settled lead) isn't shown as fact: Time TBD until the re-read (30 s), feed's kept in `fh`.
    // 0177 bounce 1: on a read that put its week first, the contest memos and session leads come late and can be refused
    // (`ok` false; no document is an answer): the days it warmed hold the feed's session the same way until the
    // re-read (`warming`, a few seconds), so a session the memos would have contested is never shown as fact.
    const held = new Set([...uncheckedDays, ...(memosRead.ok && leadsRead.ok ? [] : warming.filter(inRange))]);
    heldDays = held;
    if (held.size) fixed = holdUnchecked(fixed, held);
    // 0114 bounce 3: a window day missing or stale asks the reader's browser for the fill (`/api/xcheck/fill`), which
    // runs in an invocation of its own. Same gate as the in-request fill it replaces: ranges that overlap the window.
    fill = from <= windowEnd(today) && windowDays(today).some((d) => !done.has(d) || !!w?.stale?.includes(d));
    // A day no colo has is fetched after the response, so curl readers and unfurls still fill new days (the browser's
    // `/api/xcheck/fill` refreshes stale ones). Last in the invocation: it succeeds when the read left budget (a warm
    // read does) and is simply refused otherwise, which is never remembered as Nasdaq failing.
    const none = windowDays(today).filter((d) => !done.has(d));
    if (from <= windowEnd(today) && none.length) ctx.waitUntil(fillWindow(none, today, ctx, inRange, env, true).catch(() => ({})));
  }
  // 0127: last, so no later step (a past-row move, a hold) can blank it: a report day the company's 8-K settled.
  fixed = applySettledEvents(fixed, SETTLED, today);
  // 0184: and a row ahead the company hasn't dated takes the session its recent 8-Ks settled over the feed's placeholder.
  fixed = applyFiledHabit(fixed, SETTLED, today, overrideCall(today), recordHabit(today), heldDays);
  // 0185: a projection weeks before the company's usual day for that quarter isn't its report day: off the calendar.
  fixed = withoutEarly(fixed, SAME_Q, today);
  // 0224: and never a report for a company that had stopped trading by then (acquired, delisted: data/delisted.json).
  fixed = withoutGone(fixed, DELISTED);
  // 0139: and a report day whose EPS the company's release settled carries that figure, whatever this colo's feed said.
  fixed = applySettledFigures(fixed, FIGURES, today, estCur);
  // 0201: a company-dated row still bare a trading day after its report takes the feed's actual for that quarter.
  // 0217: from the report day's session on, so a range that starts today runs it too.
  if (from <= today) fixed = await feedActuals(fixed, today, env, ctx).catch(() => fixed);
  // 0140: a dollar row whose actuals came in another currency (VinFast's dong) says so (`ac`): never "$", never graded.
  fixed = tagActualCurrency(fixed, estCur);
  // 0129: after every step that could fill them: a company-dated row still bare because its figures couldn't be read
  // says so (`fu`) and names its day in a warning, so the client retries instead of showing "No figures yet".
  const unreadMarks = markUnreadFigures(fixed, unreadFigures, today);
  // 0180 re-review: last, so the raw row says what every surface draws: a session the two calendars contest is Time TBD
  // (`h: ""`), the feed's kept in `fh`, never the feed's placeholder as the row's time (C's projected Jan 14 "amc").
  fixed = unreadMarks.events.map(settleContested);
  warnings.push(...unreadMarks.warnings);
  // 0198: a day whose feed read was refused and that has nothing to show (no copy, no company date) isn't a failure yet:
  // the client's quiet re-reads (`_r` 1 and 2) usually load it. Until the last of them it is "still loading"
  // (`loadingDays`, also unchecked), never "Couldn't load" over an empty, quiet holiday day. The re-read that is the
  // client's last (`_r` ≥ 2) says "Couldn't load" as before (0026). A day with rows on it keeps its warning: those rows
  // alone would read as the whole day.
  const loadingDays = loadingNotFailed(days, results, fixed, retryOf(url));
  const stillLoading = new Set(loadingDays);
  const shownWarnings = warnings.filter((w) => !stillLoading.has(DAY_OF_LOAD.exec(w)?.[1] ?? ""));
  for (const d of loadingDays) delete causes[d];
  if (loadingDays.length) uncheckedDays = [...new Set([...uncheckedDays, ...loadingDays])].sort();
  const body: CalendarResponse = { from, to, events: fixed, asOf: new Date().toISOString(), warnings: shownWarnings, ...(pending ? { pending } : {}), ...(unchecked ? { unchecked } : {}), ...(uncheckedDays.length ? { uncheckedDays } : {}), ...(loadingDays.length ? { loadingDays } : {}), ...(fill ? { fill: 1 as const } : {}), ...(warming.length ? { warming } : {}), ...(Object.keys(causes).length ? { causes } : {}) };
  // 0020: the recap week's reported rows, kept for the share image (from this body: no clone, no second parse).
  keepRecapWeek(from, to, body, ctx);
  // An unchecked answer must not sit in the browser for 10 minutes: the next read is the checked one.
  return json(body, uncheckedDays.length || shownWarnings.length || warming.length || loadingDays.length ? 30 : 600);
}

// ── Yahoo candles ───────────────────────────────────────────────────────
interface Candles { t: number[]; o: number[]; h: number[]; l: number[]; c: number[] }
async function candles(symbol: string, range: string, ctx: ExecutionContext): Promise<Candles> {
  return cached(`yc:${symbol}:${range}`, 3600, ctx, async () => {
    const hosts = ["query1", "query2"];
    let lastErr: unknown;
    for (const h of hosts) {
      try {
        const d = await getJson<any>(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(symbol))}?range=${range}&interval=1d`, UA);
        const r = d.chart.result[0];
        const q = r.indicators.quote[0];
        const out: Candles = { t: [], o: [], h: [], l: [], c: [] };
        r.timestamp.forEach((t: number, i: number) => {
          if (q.close[i] == null) return;
          out.t.push(t); out.o.push(q.open[i]); out.h.push(q.high[i]); out.l.push(q.low[i]); out.c.push(q.close[i]);
        });
        return out;
      } catch (e) { lastErr = e; }
    }
    throw lastErr;
  });
}
// nyDate: see shared/depth.ts (arithmetic, never Intl in a hot loop).

// ── /api/ticker/:symbol ────────────────────────────────────────────────
/** Finnhub's metric=all is ~200 KB (170 KB of quarterly series). Keep only what the grades and quarter bars read,
 *  so a cached copy is ~10 KB and parsing it stays well inside the free plan's CPU budget (Cloudflare 1102). */
const SERIES_KEYS = ["eps", "salesPerShare", "grossMargin", "operatingMargin"];
function slimMetric(raw: any) {
  const q = raw?.series?.quarterly ?? {};
  const quarterly: Record<string, unknown[]> = {};
  for (const key of SERIES_KEYS) if (Array.isArray(q[key])) quarterly[key] = q[key].slice(0, 12);
  return { metric: raw?.metric ?? {}, series: { quarterly } };
}

/** 0096: judged quarters the setup grade needs before it scores a track record. */
const MIN_BEAT_RECORD = 2;

/**
 * The finished sheet, edge-cached for 5 minutes: sheets, share pages and OG cards all read one small JSON.
 * 0043: a sheet that lost its date or history to a rate limit is cached for 30 s only, and the last good copy
 * (`tk:stale:v17:SYM`, 24 h) stands in for it, marked as an earlier read. `ttl` is what both cache layers use. Bumped for 0139 (copies from before it carry BMO/BNS feed actuals as a beat; v14: RY/TD/CM and any unsettled non-dollar feed actual; v15: Nasdaq's dollar pair as CM/RY's beat; v16: 0149, copies from before it quote CHWY's GAAP estimate unlabelled; v17: 0151, copies from before it count in-line reports as beats or misses; v18: 0162, copies from before it quote Costco's $4.93 without the $5.66 its release prints), 0106 (copies from before it carry Finnhub's raw cap label) and 0073 (the cap scaled to the last close, with `capAt`).
 */
/** 0224: every copy of a sheet, cached or fresh, says when the company stopped trading, points a renamed ticker to its new
 *  one, and shows an old quote as a last trade (shared/delisted.ts `settleSheet`). */
async function tickerEntry(symbol: string, env: Env, ctx: ExecutionContext): Promise<{ data: TickerResponse; ttl: number; built?: true }> {
  const { data, ttl, built } = await tickerEntryCached(symbol, env, ctx);
  return { data: settleSheet(data, symbol, data.profile?.name ?? U[symbol]?.n ?? delistedName(DELISTED, symbol) ?? symbol, DELISTED, iso(todayNY())), ttl, ...(built ? { built } : {}) };
}
async function tickerEntryCached(symbol: string, env: Env, ctx: ExecutionContext): Promise<{ data: TickerResponse; ttl: number; built?: true }> {
  const key = new Request(`https://cache.metaphases.internal/${encodeURIComponent(`tk:v12:${symbol}`)}`);
  const staleKey = new Request(`https://cache.metaphases.internal/${encodeURIComponent(`tk:stale:v18:${symbol}`)}`);
  const hit = await caches.default.match(key);
  if (hit) { const data = (await hit.json()) as TickerResponse; return { data, ttl: sheetTtl(data) }; }
  const built = await buildTicker(symbol, env, ctx);
  const today = iso(todayNY());
  let data = built;
  if (isDegraded(built)) {
    const old = await caches.default.match(staleKey).then((r) => (r ? (r.json() as Promise<StaleSheet>) : null)).catch(() => null);
    const ny = todayNY();
    const nowMin = ny.getHours() * 60 + ny.getMinutes();
    // 0092: a date taken from the calendar (`symbol=` failed) still prefers a usable last good copy of the whole sheet.
    const calDate = built.warnings.includes(CALENDAR_NEXT);
    if ((calDate || built.warnings.includes("Upcoming date unavailable.")) && staleUsable(old, today, nowMin)) data = standIn(old, today);
    // Only the past reports failed (or the date came from the calendar): keep the fresh date and report-day state,
    // borrow the history.
    else if (!built.warnings.includes("Upcoming date unavailable.") && built.warnings.includes("Earnings history unavailable.")) { if (staleUsable(old, today, nowMin, "history")) data = borrowHistory(built, old, today); }
  } else {
    const s: StaleSheet = { at: Date.now(), day: today, data: built };
    // 0191 bounce 1 review: a sheet whose estimate source didn't answer never replaces the last good copy.
    const keepOld = !!built.next?.estMissing;
    // 0128: the calendar shows this sheet's estimate on a company-dated row the feed lacks (a full build only).
    rememberSheetEstimate(env, symbol, built.next, today, ctx, READ_AT.get(built));
    if (!keepOld) ctx.waitUntil(caches.default.put(staleKey, new Response(JSON.stringify(s), { headers: { "Cache-Control": `public, max-age=${SHEET_STALE_TTL}`, "Content-Type": "application/json" } })).catch(() => {}));
  }
  const ttl = sheetTtl(data);
  ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(data), { headers: { "Cache-Control": `public, max-age=${ttl}`, "Content-Type": "application/json" } })).catch(() => {}));
  return { data, ttl, built: true };
}
async function tickerData(symbol: string, env: Env, ctx: ExecutionContext): Promise<TickerResponse> {
  return (await tickerEntry(symbol, env, ctx)).data;
}

async function ticker(symbol: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { data, ttl } = await tickerEntry(symbol, env, ctx);
  return json(data, ttl);
}

/** 0197: this isolate's recent uncached Nasdaq history reads (outcome and failure kind only), for /api/health. */
const SHEET_READS: SheetRead[] = [];
/** Nasdaq's past report dates for one company, counted in SHEET_READS. */
function nqSurprise(symbol: string): Promise<any> {
  // Review: 8 s, so a read that never answers (0201's case) is counted as a timeout instead of vanishing.
  return nqCall(() => getJson(`https://api.nasdaq.com/api/company/${symbol}/earnings-surprise`, UA, 8000)).then(
    (v) => { noteSheetRead(SHEET_READS, { at: Date.now(), ok: true, sym: symbol }); return v; },
    (e) => { noteSheetRead(SHEET_READS, { at: Date.now(), ok: false, sym: symbol, error: readFailure(e) }); throw e; },
  );
}

/** The sheet's note when Nasdaq's past report dates fail (0206 narrows it to the quarters no other source dates). */
const PAST_DATES_DOWN = "Past report dates unavailable — reaction history skipped.";

async function buildTicker(symbol: string, env: Env, ctx: ExecutionContext): Promise<TickerResponse> {
  const k = env.FINNHUB_API_KEY;
  const warnings: string[] = [];
  const today = iso(todayNY());
  let calReadAt: number | undefined;
  const settle = async <T>(label: string, p: Promise<T>): Promise<T | null> => {
    try { return await p; } catch { warnings.push(label); return null; }
  };
  const fh = <T>(path: string, ttl: number) => cached<T>(`fh:${path}`, ttl, ctx, () => getJson<T>(`${FH}/${path}${path.includes("?") ? "&" : "?"}token=${k}`));

  const [profile, quote, metric, recs, surprises, feedUpcoming, nasdaq, chart] = await Promise.all([
    settle("Company profile unavailable.", fh<any>(`stock/profile2?symbol=${symbol}`, 86400)),
    settle("Live quote unavailable.", fh<any>(`quote?symbol=${symbol}`, 120)),
    settle("Fundamentals unavailable — quality grade skipped.", cached<any>(`fh:metric:slim:v1:${symbol}`, 21600, ctx, async () => slimMetric(await getJson<any>(`${FH}/stock/metric?symbol=${symbol}&metric=all&token=${k}`)))),
    settle("Analyst ratings unavailable.", fh<any[]>(`stock/recommendation?symbol=${symbol}`, 43200)),
    settle("Earnings history unavailable.", fh<any[]>(`stock/earnings?symbol=${symbol}`, feedListTtlFor(symbol, today))),
    // 0128 bounce 1: the reading carries when it was fetched, so an older copy at another colo never wins the shared estimate.
    settle("Upcoming date unavailable.", cached<{ at: number; v: any }>(`fh:at:v1:calendar/earnings?symbol=${symbol}&from=${addDays(today, -40)}&to=${addDays(today, 120)}`, 3600, ctx, async () => ({ at: Date.now(), v: await getJson<any>(`${FH}/calendar/earnings?symbol=${symbol}&from=${addDays(today, -40)}&to=${addDays(today, 120)}&token=${k}`) })).then((r) => { calReadAt = r.at; return r.v; })),
    settle(PAST_DATES_DOWN, cached<any>(`nq:surprise:${symbol}`, 43200, ctx, () => nqSurprise(symbol))),
    settle("Price history unavailable — setup grade skipped.", candles(symbol, "2y", ctx)),
  ]);

  // 0046: per-share figures in the tracked share's unit (BRK.B: Finnhub's are per Class A share).
  const listOf = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  for (const e of listOf(feedUpcoming?.earningsCalendar)) { e.epsEstimate = shareEps(symbol, e.epsEstimate); e.epsActual = shareEps(symbol, e.epsActual); }
  // 0092: `symbol=` rate-limited (peak week): the calendar's cached days already list the next report (their per-share
  // figures are in the share's unit already). Overrides apply below as usual. Nothing cached: no date, as before.
  let upcoming = feedUpcoming;
  if (!upcoming) {
    const fromCal = await calendarNext(symbol, today);
    if (fromCal.length) upcoming = { earningsCalendar: fromCal };
    // Only a report still to come is an upcoming date; a row that already has today's figures (NTES) is not.
    const at = warnings.indexOf("Upcoming date unavailable.");
    if (at >= 0 && fromCal.some((e) => e.epsActual == null && e.revenueActual == null)) warnings.splice(at, 1, CALENDAR_NEXT);
  }
  for (const f of listOf(surprises)) { f.estimate = shareEps(symbol, f.estimate); f.actual = shareEps(symbol, f.actual); }
  // 0140: a feed actual in another currency from its dollar estimate (VinFast's dong) is no dollar figure: it never
  // reaches the history, the beat record or "last quarter". The calendar's row for the report keeps it, labelled (`ac`).
  for (const f of listOf(surprises)) if (actualCurrency(symbol, { eE: f.estimate, eA: f.actual }, estCur(symbol)) !== undefined) f.actual = null;
  const epsSeries: unknown = metric?.series?.quarterly?.eps;
  const quarterly = Array.isArray(epsSeries) ? { ...metric.series.quarterly, eps: epsSeries.map((p) => ({ ...p, v: shareEps(symbol, p.v) })) } : metric?.series?.quarterly;
  const cal: any[] = companyRows(symbol, upcoming?.earningsCalendar ?? [], today);
  // 0152 review: a dollar report the release settled is that pair in the feed's own rows too, so the paths that read
  // them (Nasdaq down: `stock/earnings`; Nasdaq not listing it yet: the `symbol=` row) never quote EIX's $0.14.
  for (const f of listOf(surprises)) { const s = settledDollarPair(FIGURES, symbol, today, { quarter: f.quarter, year: f.year, period: f.period }); if (s) { Object.assign(f, { actual: s.eps, estimate: s.est, surprisePercent: s.est != null && s.est !== 0 && s.eps != null ? ((s.eps - s.est) / Math.abs(s.est)) * 100 : null }); if (s.basis === "reported" && s.est === null) OFF_BASIS_FEED.add(f); if (s.unprinted) UNPRINTED_FEED.set(f, s.unprinted); } }
  for (const r of cal) { const s = typeof r?.date === "string" && r.date <= today ? settledDollarPair(FIGURES, symbol, today, { date: r.date }) : undefined; if (s) { Object.assign(r, { epsActual: s.eps, epsEstimate: s.est, ...(s.eps === null ? { revenueActual: null } : {}) }); if (s.basis === "reported" && s.est === null) OFF_BASIS_FEED.add(r); if (s.unprinted) UNPRINTED_FEED.set(r, s.unprinted); } }
  // 0127: a report day the company's 8-K settled reads that session first, whatever the row or the habit says.
  const settledOn = (date: string | undefined) => settledHour(SETTLED, symbol, date, today);
  // 0080: figures on a past day the company's report history says it never reported on (PATH, Nov 12) aren't a
  // report: drop them, so the quarter reads as not reported yet instead of "Just reported · missed by 44%".
  const nqHist = nasdaq ? nqReports(nasdaq) : null;
  // Both of the calendar's signals (0080's `nx` and the history), so the sheet and the calendar agree.
  for (const e of cal) {
    if (e.date < today && (e.epsActual != null || e.revenueActual != null) && phantomReport(e.date, nqHist, today, e.source) && (await nasdaqDayOmits(symbol, e.date, today, ctx))) { e.epsActual = null; e.revenueActual = null; }
  }
  // 0121: Finnhub's per-symbol calls failed (rate limit). `symbol=` would have listed the newest report with its session
  // and pair; the calendar's cached row for that day is the same feed's (cache only, at most 4 reads), so it stands in.
  // Nothing cached: that report's session stays unknown below, never guessed from price moves.
  // `symbol=` is the call that dates past reports with a session; `stock/earnings` only lends figures (no session).
  const fhDown = feedUpcoming == null;
  const nqNewest = fhDown ? nqDate(nasdaq?.data?.earningsSurpriseTable?.rows?.[0]?.dateReported) : null;
  if (nqNewest && nqNewest < today && !cal.some((e) => e.date < today && Math.abs(daysApart(e.date, nqNewest)) <= 3)) {
    const r = await calendarRowNear(symbol, nqNewest);
    // Review: dollar rows only (a CN¥ pair must never read as dollars on a sheet whose profile also failed), and a
    // company-dated row keeps the company's word (`source`), so `ownSession` never fills its blank session.
    if (r && r.d < today && !(r.ec && r.ec !== "USD")) cal.push({ symbol, date: r.d, hour: r.h ?? "", quarter: r.q, year: r.y, epsEstimate: r.eE, epsActual: r.eA, revenueEstimate: r.rE ?? null, revenueActual: r.rA ?? null, ...(r.o ? { source: r.o } : {}) });
  }
  // 0123: a projected row for the quarter Nasdaq already dates (ZS Dec 2 after its Nov 23 report) is no next report.
  const nqReported = listOf(nasdaq?.data?.earningsSurpriseTable?.rows).slice(0, 2).map((r) => nqDate(r?.dateReported)).filter((d): d is string => d != null);
  // 0138: and the quarter Nasdaq's newest report was for, so a feed row a day or so after it (CRDO Dec 2 after its Dec 1
  // report of the Oct 31 quarter) is that report, not the next one.
  const nqNewestPe = nqDate(nasdaq?.data?.earningsSurpriseTable?.rows?.[0]?.dateReported) === nqReported[0] ? nqPeriodEnd(nasdaq?.data?.earningsSurpriseTable?.rows?.[0]?.fiscalQtrEnd) : null;
  // 0140: as for `surprises` above: a past actual in another currency is no dollar figure for the history. Review: never
  // today's row, whose figures make the report "reported" (the outcome is tagged `ac` below instead).
  for (const e of cal) {
    if (e.date >= today) continue;
    if (actualCurrency(symbol, { eE: e.epsEstimate, eA: e.epsActual }, estCur(symbol)) !== undefined) e.epsActual = null;
    if (revenueActualOff({ rE: e.revenueEstimate, rA: e.revenueActual }, estCur(symbol))) e.revenueActual = null;
  }
  // 0163: a company that changed its fiscal year (FedEx: May 31 → Dec 31). The feed's upcoming rows on the old habit
  // ("Q3 2027" on Mar 17) are no date, quarter or comparison, so they're left out and the sheet says why. Generic: its
  // quarter ends moved cycle and the row lands well after the new cycle's next report; curated: data/fiscal-changes.json.
  const fyShift = cycleShift([...listOf(quarterly?.eps).map((p: any) => p?.period), ...listOf(surprises).map((f: any) => f?.period)]);
  const fyLast = !fyShift ? null : nqNewestPe && nqReported[0] && nqNewestPe.slice(0, 7) === fyShift.newest.slice(0, 7) ? nqReported[0]
    : cal.filter((e) => e.date < today && e.date > fyShift.newest).map((e) => e.date as string).sort()[0] ?? null;
  const fyChange = activeChange(FISCAL, symbol, today);
  const oldHabit = (e: any) => e.date > today && !e.source && e.epsActual == null && e.revenueActual == null
    && ((!!fyShift && offCycle(e.date, fyShift.newest, fyLast, today) && isProjected({ date: e.date, session: e.hour || "", source: e.source }, today)) || listedDrop(FISCAL, symbol, { date: e.date, session: e.hour || "", source: e.source }, today));
  const fyDropped = cal.some(oldHabit);
  if (fyDropped) for (let i = cal.length - 1; i >= 0; i--) if (oldHabit(cal[i])) cal.splice(i, 1);
  const nextE = cal.filter((e) => e.date >= today && !alreadyReported(e, nqReported, today, nqNewestPe)).sort((a, b) => cmp(a.date, b.date))[0];
  const lastE = cal.filter((e) => e.date < today).sort((a, b) => cmp(b.date, a.date))[0];
  // 0015/0059: the calendar's Nasdaq cross-check, from the cached days (folded or not: one slow day must not
  // blind every sheet). A blank session both feeds agree on is filled before the report-day state (0039) is
  // worked out from it.
  // The rows the calendar's crossCheck compares: no company date, no figures in, not projected onto a closed day.
  const xcheck = !!nextE && !nextE.source && nextE.epsActual == null && nextE.revenueActual == null && !closedDay(nextE.date);
  let nqWin = xcheck ? await sheetWindow(today, ctx, env) : null;
  // 0083: the contests any colo has seen (read once, only when a cold window leaves a question open).
  let memosP: Promise<XMemos | null> | null = null;
  const memosOf = () => (memosP ??= readMemos(env));
  const seen: { s: string; d: string; c: Cross | null; clear?: boolean }[] = [];
  // 0057: the habit past reports are measured with. A company-dated row already carries its own session (or
  // none). Unless the window already loaded that day: read the one Nasdaq day the next report is on, on demand (one
  // shared, cached call per day), so the habit never waits for the window to reach that date. 0059: inside the
  // window, that day joins the cross-check too, so the sheet's session matches the calendar's.
  // the window already answered for that day (0114: freshly; a stale day is fetched on demand again)
  const inWin = !!nqWin && nqWin.loaded.includes(nextE?.date ?? "") && !nqWin.stale?.includes(nextE?.date ?? "");
  // 0060: also when Finnhub gives a session, so a session the two calendars disagree on is caught without waiting.
  const nqNextDay = nextE && !nextE.source && nextE.hour !== "dmh" && !inWin ? await nasdaqDayOnDemand(nextE.date, today, ctx, env) : null;
  const nqNextHour = nqNextDay?.[symbol];
  if (xcheck && nqNextDay) nqWin = withDay(nqWin, today, nextE.date, nqNextDay);
  const fhNextHour = nextE?.hour as string | undefined;
  const nqOnNext = nextE && !nextE.source ? nqNextHour ?? (nqWin?.loaded.includes(nextE.date) ? nqWin.idx[symbol]?.find((l) => l.d === nextE.date)?.h : undefined) : undefined;
  if (nqWin && nextE && !nextE.hour) { const c = crossOne(symbol, nextE.date, "", nqWin); if (c?.h) { nextE.hour = c.h; nextE.hs = "n"; } } // 0050: Nasdaq's, not the company's
  // 0108: a company date whose company named no session (nor a call time that settles one) takes Nasdaq's timed
  // listing for that same day, expected, as the calendar's crossCheck does. One shared, cached call per day.
  // Only for a day still ahead and inside the calendar's window, as `companyDayFill`: on the report day the 0039 states
  // would take Nasdaq's guess as the time results are due (review of #193).
  if (nextE?.source && !nextE.hour && nextE.epsActual == null && nextE.revenueActual == null && nextE.date > today && nextE.date <= windowEnd(today)) {
    const h = (await nasdaqDayOnDemand(nextE.date, today, ctx, env))?.[symbol];
    if (h) { nextE.hour = h; nextE.hs = "n"; }
  }
  // Past prints: Nasdaq gives the report dates (newest first).
  const rows: any[] = nasdaq?.data?.earningsSurpriseTable?.rows ?? [];
  const barDates = chart ? chart.t.map(nyDate) : []; // computed once per build
  const closeOn = (day: string, offset: number) => {
    if (!chart) return null;
    const dates = barDates;
    let i = dates.findIndex((d) => d >= day);
    if (i < 0) return null;
    if (dates[i] !== day && offset === 0) return null;
    i += offset;
    return i >= 0 && i < chart.c.length ? chart.c[i] : null;
  };
  // 0060: the two calendars give the next report different sessions (and no company notice settles it). Neither
  // feed wins blindly: the stock's own past moves say which day the market reacts on, or the moves read "—".
  // The contest is remembered per company (MS_KEY) past the report day: once the date passes, Finnhub's `symbol=`
  // drops the row and Nasdaq wipes its session, so neither feed can show it again, and a Nasdaq timeout must not
  // bring back one feed's session as fact.
  let contest: ContestMemo | null = nextE && !nextE.source && isContested(fhNextHour, nqOnNext) ? { date: nextE.date, feed: fhNextHour as Session, nasdaq: nqOnNext as Session } : null;
  if (contest) ctx.waitUntil(putJson(MS_KEY(symbol), contest, MS_TTL));
  else {
    const memo = await readJson<ContestMemo>(MS_KEY(symbol));
    // Only while nothing current answers it: the report it was about has passed (and the company didn't date it
    // since), or it's still ahead and Nasdaq can't say right now. A current agreement always wins.
    const settled = !!nextE && nextE.date === memo?.date && (!!nextE.source || (nqOnNext === "bmo" || nqOnNext === "amc"));
    const ov = memo ? activeOverrides(OVERRIDES, today)[symbol] : undefined;
    if (memo && !settled && !(ov && ov.date === memo.date) && memo.date >= addDays(today, -MS_DAYS) && (memo.date < today || memo.date === nextE?.date)) contest = memo;
  }
  const contested = !!contest;
  // 0086: a projected next report whose feed session the company's last dated report contradicts (TGT, TJX: "after
  // close" in March, every report before the open) shows the session the stock's own past moves back, marked as the
  // usual time, or none. Never the feed's guess, and that guess never decides the day past moves are measured on.
  const pastDates = rows.map((r) => nqDate(r.dateReported)).filter((d): d is string => d != null);
  // 0183: the session the company's own 8-Ks settled for its recent reports. It outranks every reaction test below (USB:
  // four before-the-open filings, yet the biggest moves came the day after, which read as "after the close").
  // 0202: when Nasdaq's past dates don't load, the filings still answer: the habit read from the file alone, before the
  // next report's day, as the calendar does (`filedHabitBefore`). Otherwise the feed's projected "after close" came back
  // on the sheet for McCormick, Abbott and Fastenal while the grid drew them before the open.
  const filedHabit = settledHabit(SETTLED, symbol, pastDates, today)
    ?? (!pastDates.length ? filedHabitBefore(SETTLED, symbol, nextE?.date && nextE.date > today ? nextE.date : addDays(today, 1), today) : undefined)
    // 0219: no settled entries (AbbVie): the company's committed record, when its results days and our settled days agree.
    // Only against a feed-dated row with a feed time, as the calendar's `applyFiledHabit` reads it, so both surfaces agree.
    ?? (nextE && !nextE.source && (nextE.hour === "bmo" || nextE.hour === "amc") && nextE.date >= today ? recordHabit(today)(symbol, nextE.date) : undefined);
  // 0184: a dated-looking feed time inside the confirm horizon (DAL's Jan 11 "after close" from Dec 21 on) is still the
  // feed's when the company never said it: its filings outrank it unless Nasdaq lists the same time that day. Bounce 1: a
  // projection onto a market holiday too (MMM's Jan 18, MLK Day, read "After close" under the holiday note), where
  // Nasdaq's listing for that day is a projection as well, so it backs nothing (as `eventProjected` on the calendar).
  const filedTimed = (row: any): boolean =>
    !!filedHabit && !!row && !row.source && (row.hour === "bmo" || row.hour === "amc") && row.hour !== filedHabit && row.date >= today && (row !== nextE || nqOnNext !== row.hour || !!closedDay(row.date));
  const settleProjected = (row: any, lastHour: string | undefined): Session | null => {
    if (!projectedTimed(row, today) && !filedTimed(row)) return null;
    const fix = projectedSession(row.hour, lastHour, pastDates, closeOn, filedHabit);
    if (fix == null) return null;
    // In place, like 0050's fill: from here on the row's session is the one shown (the feed's is in `fhNextHour`).
    row.hour = fix;
    if (fix) row.hs = "h"; else delete row.hs;
    return fix;
  };
  // 0121 review: a degraded build never settles a projection from price moves either (the row keeps the calendar's word).
  const projectedNext = !contest && !fhDown && (projectedTimed(nextE, today) || filedTimed(nextE));
  const lastHour = projectedNext ? await lastReportedHour(symbol, lastE, today, pastDates) : undefined;
  const nextFix = projectedNext ? settleProjected(nextE, lastHour) : null;
  // 0088: an unsettled projection ("") shows no session, but it is no evidence against the reports the company dated
  // (TJX, JD, XPEV): past moves keep the last dated report's session first (Nasdaq's listing for a far-out projected
  // day is a projection too, so it never outranks a dated report), then Nasdaq's, else unknown.
  let habit: Session = contest
    ? contestedSession(contest.feed, contest.nasdaq, pastDates, closeOn, filedHabit)
    : nextFix === "" ? sessionHabit(filedHabit ?? lastHour ?? lastE?.hour, nqNextHour, undefined) : sessionHabit(nextE?.hour, nqNextHour, lastE?.hour);
  // 0090: any other unknown next session (DELL's date-only notice, a blank feed time) once `symbol=` has dropped the
  // last print: the cached last report (cache only), Nasdaq's, then the stock's own moves (3 of 4), else unknown. A
  // contested session stays as 0060 settled it.
  // 0121: a degraded build (Finnhub failed) never guesses the session from price moves (UPST read "after the close"):
  // not for a contested session (unknown), and a projected next session is no evidence about past reports.
  if (fhDown && contest) habit = filedHabit ?? ""; // 0183 review: the filings need no feed
  else if (fhDown && projectedTimed(nextE, today)) habit = "";
  if (!habit && !contest) {
    const known = sessionlessDated(symbol, today) ? undefined : lastHour ?? (await lastReportedHour(symbol, lastE, today, pastDates));
    habit = fhDown ? sessionHabit(filedHabit ?? known, nqNextHour, undefined) : pastSession(known, nqNextHour, pastDates, closeOn, filedHabit);
  }
  // The last print's estimate as it stood before the report (0035), when the calendar recorded it.
  // 0120 bounce 1: by the calendar's own rule (`snapIsBar`): a snapshot missing a figure the row has isn't the bar. URBN's
  // eE-only snapshot ($1.5566, no revenue) set the sheet's bar while the calendar judged $1.53 (Nasdaq's): a "miss" on
  // the sheet, a beat on the calendar.
  // 0119 bounce 1: a company-dated row moved off the feed's day reads the snapshot the calendar used (the feed's day).
  // 0164 bounce 1: the committed bar first, under either day, as the calendar's `preReportMoved` reads it.
  const lastFileBar = lastE ? movedBar({ s: symbol, eE: lastE.epsEstimate ?? null, rE: lastE.revenueEstimate ?? null }, lastE.date, lastE.feedDate) : undefined;
  const lastSnapEntry = lastE ? lastFileBar ?? (await readSnap(lastE.feedDate ?? lastE.date))[symbol] : undefined;
  const lastSnap = lastE && snapIsBar({ s: symbol, eE: lastE.epsEstimate ?? null, rE: lastE.revenueEstimate ?? null }, lastSnapEntry) ? lastSnapEntry.eE : null;

  // Finnhub's estimates for foreign filers are in the reporting currency; Nasdaq's history is USD.
  const currency = estimateCurrency({
    estimateCurrency: profile?.estimateCurrency, currency: profile?.currency, known: U[symbol]?.ec, symbol,
    country: profile?.country || U[symbol]?.c, epsE: nextE?.epsEstimate ?? null,
    usdEps: rows.slice(0, 4).map((r) => (typeof r.eps === "number" ? r.eps : parseFloat(r.eps))),
  });
  // 0140: the company's filings are in another currency from its dollar estimates (VinFast: dong). The quarterly
  // figures come from the filings, so they keep that currency; the estimates and the Read use `currency`. Its feed
  // actuals are in dong too (dropped above), so the Read's "last quarter" is Nasdaq's dollar figure.
  const reportCur = reportingCurrency({
    estimateCurrency: profile?.estimateCurrency, epsE: nextE?.epsEstimate ?? null, symbol,
    usdEps: rows.slice(0, 4).map((r) => (typeof r.eps === "number" ? r.eps : parseFloat(r.eps))),
  });
  const usd = isUsd(currency);
  // 0049: a REIT's actual is often FFO against a GAAP estimate, so its EPS only counts as the same basis within EPS_BASIS_MAX.
  const reit = isReit(symbol, U[symbol]?.sec ?? profile?.finnhubIndustry);

  // 0038: a quarter whose projected date passed without a result has dropped off `symbol=` (future dates
  // only), so `nextE` may be the quarter after it. Keep the unreported quarter as the next report instead,
  // with its passed date and estimates when the cached calendar still holds its row.
  const reportedDates = rows.map((r) => nqDate(r.dateReported)).filter((d): d is string => d != null);
  // 0214: with Nasdaq's dates missing, the company's own results 8-Ks (data/report-dates.json) give the cadence, so a skipped
  // quarter is still caught (RTX: the feed's next is April's Q1; its December quarter is due late January). Never when the
  // feed holds a report newer than the committed file's newest (a stale file would call that quarter skipped).
  // Review: only a fresh file, only a quarterly filed cadence (filedQuarterly), and never when the feed's newest reported quarter
  // ended after the file's newest filing (the file is behind a report the feed already has).
  const filedRaw = reportedDates.length >= 2 || !REPORT_DATES.asOf || daysApart(REPORT_DATES.asOf, today) > FILED_FRESH_DAYS ? [] : filedCadence(REPORT_DATES.dates?.[symbol] as any, today);
  const filedDays = filedQuarterly(filedRaw) ? filedRaw : [];
  // 0215: whether the feed's newest quarter is our own settled report on a day, by order (never by Finnhub's `period`, which
  // for an offset fiscal year can fall after the report day: HD's Q3, out Nov 17, as Nov 30).
  const pastSrc = { settled: SETTLED, days: SETTLED_DAYS, filed: REPORT_DATES };
  const feedNewest = (day: string | undefined) => (day ? feedNewestOn(symbol, listOf(surprises).slice(0, 4), pastSrc, today, day) : null);
  const fileBehind = !!filedDays[0] && ((!!lastE && (lastE.epsActual != null || lastE.revenueActual != null) && lastE.date > addDays(filedDays[0], 3))
    || (!feedNewest(filedDays[0]) && listOf(surprises).some((f: any) => typeof f?.period === "string" && f.period.slice(0, 10) >= filedDays[0])));
  const fromFiled = reportedDates.length < 2 && !fileBehind && filedDays.length > 0;
  const cadence = fromFiled ? filedDays : reportedDates;
  // 0078: no future feed row at all (the quarter's projected day passed and `symbol=` dropped it): the newest cached
  // row after the last report is the quarter still to come, so the sheet never goes blank before Nasdaq's day.
  const orphan = !nextE && cadence.length >= 2 ? await newestRow(symbol, lookbackDays(today, addDays(cadence[0], 30))) : null;
  const skip = skippedQuarter(nextE, cadence) ?? passedQuarter(orphan, cadence);
  // 0214: no feed row for the company at all (GLW, AFL, HD, LOW in late December): the quarter after its newest dated report is
  // the next one, with no date (0182's undated report, usually out when it was a year earlier). The newest report's quarter is
  // the feed's own last report (calendar row) on that day, else its newest reported quarter whose end stands for that day.
  const newestFeedQ = (() => {
    if (nextE || orphan || skip || fhDown || fyDropped || fyChange || cadence.length < 2) return null;
    if (lastE && Math.abs(daysApart(lastE.date, cadence[0])) <= 3) return { q: { quarter: lastE.quarter, year: lastE.year }, pe: null };
    if (lastE && lastE.date > addDays(cadence[0], 3)) return null; // the feed knows a newer report than our dates do
    // 0215: our settled report on the newest day, when it is the feed's newest quarter, names it in the calendar's labels.
    // Review: in the feed's own labels (Nasdaq's quarter count reads them, `periodEndOf`). And a settled report on that day that
    // the feed's newest quarter isn't (a feed a report behind, labels drifted) leaves `period` no say: quiet, never the quarter
    // that's already out.
    const f0 = listOf(surprises)[0];
    if (feedNewest(cadence[0])) return f0 ? { q: { quarter: f0.quarter, year: f0.year }, pe: null } : null;
    const own = settledAnchor(symbol, SETTLED_DAYS, today);
    if (own && Math.abs(daysApart(own.date, cadence[0])) <= 3) return null;
    const f = listOf(surprises)[0];
    return f && typeof f.period === "string" ? { q: { quarter: f.quarter, year: f.year }, pe: String(f.period).slice(0, 10) } : null;
  })();
  const feedless = newestFeedQ ? unlistedQuarter(newestFeedQ.q, cadence, today, newestFeedQ.pe) : null;
  let pending: { quarter: number; year: number; passed: string; hour: Session; eE: number | null; rE: number | null } | null = null;
  let skipRow: EarningsEvent | null = null;
  let companyDated = false;
  let skipContested: { date: string; session: Session } | null = null;
  let skipChecking = false;
  if (skip) {
    let row = !nextE && orphan ? orphan : await passedRow(symbol, skip, lookbackDays(today, addDays(cadence[0], 45)));
    // 0080: the cached calendar row keeps the feed's figures; the same history check withholds them here.
    if (row && (row.eA != null || row.rA != null) && phantomReport(row.d, nqHist, today, row.o) && (row.nx || (await nasdaqDayOmits(symbol, row.d, today, ctx)))) row = settleFiguresRow(row, nqHist, today);
    skipRow = row;
    // Only call it pending when the calendar shows the quarter's day passed at least two trading days ago with no
    // figures. A fresher row, a row with figures, or no row at all (this colo never cached it) can just be a feed
    // that's a day behind a normal report, and that must not read as a missed report.
    // A company-announced date for this quarter that has passed means it reported on that day (AXON, Nov 5),
    // whatever the cached Finnhub projection (Nov 2) says: the feeds are only behind.
    const ov = activeOverrides(OVERRIDES, today)[symbol];
    companyDated = !!ov && ov.quarter === skip.quarter && ov.year === skip.year;
    // 0078: Nasdaq still lists this quarter on a later day (and the company hasn't dated it): the passed feed day
    // is contested, not missed and not "results expected". Same check as the calendar's row (crossOne's past path).
    // 0083: a cold window is no evidence either way, so the row is "still checking", never "results expected".
    if (!companyDated && row && row.eA == null && row.rA == null && !row.od) {
      const w = nqWin ?? (await sheetWindow(today, ctx, env));
      if (w && !w.stale?.length) seen.push({ s: symbol, d: row.d, c: crossOne(symbol, row.d, (row.h ?? "") as Session, w), clear: windowCovered(w, today) });
      const st = dayStanding(symbol, row.d, (row.h ?? "") as Session, w, windowCovered(w, today) ? null : await memosOf(), today);
      if (st.k === "contested") skipContested = { date: st.c.xd!, session: st.c.xh ?? "" };
      // Positive evidence that's usually cached already (0080's day read): Nasdaq's own calendar lists the company on
      // the feed's day, so that was the report day and the figures are just late.
      else if (st.k === "checking") skipChecking = !(await nasdaqDayLists(symbol, row.d, today, ctx));
    }
    if (!companyDated && !skipContested && row && row.eA == null && row.rA == null && tradingDaysSince(row.d, today) >= 2) {
      pending = { ...skip, passed: row.d, hour: (row.h ?? "") as Session, eE: row.eE ?? null, rE: row.rE ?? null };
    }
  }
  // A company-dated row that the override had to create carries no estimates; borrow the calendar's for that quarter.
  if (nextE?.source && nextE.epsEstimate == null && nextE.revenueEstimate == null) {
    const row = await passedRow(symbol, nextE, lookbackDays(today, addDays(today, -LOOKBACK_DAYS)));
    if (row && row.eA == null) { nextE.epsEstimate = row.eE; nextE.revenueEstimate = row.rE; }
  }
  // The sheet explains a non-USD basis next to the estimates (next.currency); no partial-data warning needed.

  // 0039: a report that's out (or due, with its session over) is said so the same day. Today's row: Finnhub's
  // `symbol=` answer, else the calendar route's cached day (whose estimate is already the pre-report bar, 0035).
  // The day after, `symbol=` has dropped the row (future dates only), so use the skipped quarter's cached row.
  // 0185: the feed's projection (no company date, no Nasdaq listing in the window) comes weeks before the company has ever
  // reported this quarter (BP: Jan 14 against Feb 10 last year): not the report day. The same "date not found yet · usually
  // out early February" as 0182, from the company's own history (live; the committed copy only when Nasdaq didn't answer).
  // Decided before the report-day states, so the early day itself and the days after it (a cached `skipRow`) never come
  // back as "results expected" or "date being checked" on that day (review).
  const sameQ = sameQuarterOf(rows.map((r) => ({ date: nqDate(r.dateReported), period: periodKey(r.fiscalQtrEnd) }))) ?? (rows.length || !fileCurrent(SAME_Q, today) ? null : SAME_Q.rows[symbol]);
  const nqListed = nqOnNext !== undefined || !!nqWin?.idx?.[symbol]?.some((l) => l.d > (reportedDates[0] ?? ""));
  const earlyNext = nextE && !skip && !nextE.source && nextE.epsActual == null && nextE.revenueActual == null && !nqListed
    ? earlyProjection(nextE.date, sameQ, today, nextE.date <= today) : null;
  const earlySkip = !earlyNext && skip && skipRow && !companyDated && !skipContested && !skipRow.o && skipRow.eA == null && skipRow.rA == null && !nqListed
    ? earlyProjection(skipRow.d, sameQ, today, true) : null;
  // 0191: a company-dated report the feed has no row for (KBH's Dec 22 Q4: Finnhub skips the quarter) has no estimate;
  // Nasdaq's day calendar for that day lists the consensus going in (one cached call, read only for such a row, dollars
  // only). Nasdaq gives no revenue, so that stays "—". The sheet says the number is Nasdaq's (`estFrom`), and 0128's
  // document carries it to the calendar row. Review: filled on `nextE` before the report-day state is built, so the bar
  // stays through "results expected" on the day itself.
  // 0191 bounce 1: from Cloudflare, Nasdaq's day calendar fails for hours at a time (KBH's sheet read "—" three days
  // running). A failed read takes the consensus an earlier sheet read (the 0128 document, KV), and with none, the sheet
  // says the source couldn't be reached (`estMissing`) instead of a bare "—", and never writes that "—" to the document.
  let nqEst: number | null = null;
  let nqUnread = false;
  if (nextE && isUsd(currency ?? "USD") && bareCompanyDated(nextE, today)) {
    let failed = false;
    // Review: an empty answer (no forecasts at all, or Nasdaq's 200 error shape) for a day within two weeks, the day this
    // company itself announced, is no answer either. Further out, Nasdaq may not have listed the day yet.
    const day = await nasdaqDay(nextE.date, today, ctx).catch((e) => { failed = !/empty/.test(String((e as Error)?.message ?? e)) || nextE.date <= addDays(today, 14); return null; });
    nqEst = day ? nasdaqEstimateFor(symbol, nextE, day.e, today) : null;
    if (failed) {
      nqEst = rememberedNasdaqEstimate(await sheetEstimates(env, ctx).catch(() => null), symbol, nextE, today);
      nqUnread = nqEst == null;
    }
    if (nqEst != null) nextE.epsEstimate = nqEst;
  }
  // 0243: with no live estimate from either source (GS Jan 19: no feed row for the quarter, Nasdaq answering 520), a dated
  // consensus committed in `data/est-snapshots.json` is the bar, labelled with the day it was read (`estFrom: "seed"`).
  let seedAt: string | null = null;
  let seedE: number | null = null;
  if (nextE && nqEst == null && isUsd(currency ?? "USD") && bareCompanyDated(nextE, today)) {
    const seed = seededEstimate(EST_BUNDLE, symbol, nextE.date, today);
    if (seed) {
      nextE.epsEstimate = seed.eE;
      nextE.revenueEstimate = seed.rE;
      seedAt = seed.at;
      seedE = seed.eE;
    }
  }
  const nyNow = todayNY();
  const nowMin = nyNow.getHours() * 60 + nyNow.getMinutes();
  let outcome: Outcome = null;
  let recentReport: { row: DayRow; said: boolean } | null = null; // 0157
  // 0078: Nasdaq lists the report on another day and the company hasn't dated it: the feed's day coming isn't a
  // report day, so it stays an unconfirmed date (with Nasdaq's day named below), never "results expected".
  // 0083: the same question when the window is cold: a contest another read saw still counts, and a day nothing can
  // rule a contest out for yet is "still checking" once its session passes, not "results expected".
  const todayStanding = !!nextE && nextE.date === today && !nextE.source && nextE.epsActual == null && nextE.revenueActual == null
    ? dayStanding(symbol, today, (nextE.hour || "") as Session, nqWin, nqWin && windowCovered(nqWin, today) ? null : await memosOf(), today)
    : null;
  const todayContested = todayStanding?.k === "contested";
  if (nextE && nextE.date === today && !todayContested && !earlyNext) {
    const row = await passedRow(symbol, nextE, [today]);
    const snapRaw = (await readSnap(today))[symbol]?.eE;
    const snapE = sameEpsUnit(symbol, snapRaw, nextE.epsEstimate ?? row?.eE) ? snapRaw : undefined;
    const day: DayRow = {
      // 0084: a company-dated day keeps the company's session, even none (a call time alone isn't one): the raw
      // day row still carries the feed's old session (HP: "after close" on a day the call is at 10 a.m.).
      date: today, hour: (nextE.source ? nextE.hour : nextE.hour || row?.h) || "", quarter: nextE.quarter, year: nextE.year,
      eE: row?.eE ?? snapE ?? nextE.epsEstimate ?? null, eA: nextE.epsActual ?? row?.eA ?? null,
      rE: row?.rE ?? nextE.revenueEstimate ?? null, rA: nextE.revenueActual ?? row?.rA ?? null,
      ...(row?.nE != null ? { nE: row.nE } : {}),
      ...(row && row.nA !== undefined ? { nA: row.nA } : {}),
      ...(row?.pr ? { pr: row.pr } : {}),
    };
    // 0217: a company-dated report whose session has passed takes the feed's actual for the quarter as soon as the feed
    // has it (the calendar's own rule, `wantsFeedActual`), so the sheet and its unfurl stop saying "none in yet".
    if (nextE.source && day.eA == null && day.rA == null && currency === "USD") {
      // Review: a bar from the pre-report snapshot stays the bar (`pr: "s"`), as on the calendar row.
      const snapBar = !row?.eE && snapE != null && day.eE === snapE;
      const ev = { s: symbol, d: today, h: day.hour, q: nextE.quarter, y: nextE.year, eE: day.eE, eA: null, rE: day.rE, rA: null, o: nextE.source, t: 0, ...(day.pr ? { pr: day.pr } : snapBar ? { pr: "s" } : {}) } as unknown as EarningsEvent;
      if (wantsFeedActual(ev, today, feedDollars, nowMin)) {
        const f = withFeedActual(ev, feedQuarterFor(ev, listOf(surprises)));
        if (f.eA != null) { day.eA = f.eA; day.eE = f.eE; }
      }
    }
    outcome = reportOutcome(day, today, nowMin);
  } else if (skip && skipRow && !pending && !companyDated && !skipContested && !earlySkip) {
    outcome = reportOutcome({ date: skipRow.d, hour: skipRow.h ?? "", quarter: skip.quarter, year: skip.year, eE: skipRow.eE ?? null, eA: skipRow.eA ?? null, rE: skipRow.rE ?? null, rA: skipRow.rA ?? null, ...(skipRow.nE != null ? { nE: skipRow.nE } : {}), ...(skipRow.nA !== undefined ? { nA: skipRow.nA } : {}), ...(skipRow.pr ? { pr: skipRow.pr } : {}) }, today, nowMin);
  } else if (!outcome && !pending && !skipContested && !reportCur && !(nextE && nextE.date === today)) {
    // 0157: the day after a report Nasdaq hasn't listed yet. `symbol=` dates future reports only and 0141/0144's `latest`
    // needs Nasdaq's row, so THOR's sheet led with a March projection ("versus $0.78 last quarter") beside the $0.03 our
    // own calendar shows, and lululemon/GameStop showed no report at all. The calendar's cached row for that day says it.
    recentReport = await recentCalendarReport(symbol, { today, lastE, nextE, newestNq: reportedDates[0] ?? null, prevNq: reportedDates[1] ?? null, fhNewest: listOf(surprises)[0] ?? null, currency, nqHist, ctx, feedQuarters: listOf(surprises) });
    if (recentReport) outcome = { kind: "reported", row: recentReport.row };
  }
  // 0087: a reported row this colo hasn't judged against the pre-report bar (a cold day cache, so Finnhub's estimate as
  // revised after the print, or a day cached while Nasdaq was down) goes through the calendar's own step, so the sheet,
  // its history row and the unfurl quote the estimate the calendar judges with (TGT $2.05, not $2.09).
  if (outcome?.kind === "reported" && !outcome.row.pr) outcome = { kind: "reported", row: await preReportRow(symbol, outcome.row, today, ctx) };
  // 0139: a report whose EPS the company's release settled is reported, with that figure and judged on it alone (not
  // Nasdaq's pair), whatever the feed's row or this colo's cached day said.
  const filed = outcome ? settledEps(FIGURES, symbol, outcome.row.date, today) : undefined;
  if (outcome && filed && filed.currency === currency) {
    // Bounce 2: against the settled consensus too, so no colo's revised or dollar estimate gives another verdict.
    const { nA: _nA, nE: _nE, pr: _pr, ...row } = outcome.row;
    outcome = { kind: "reported", row: { ...row, eA: filed.eps, eE: filed.est, rA: filed.rev ?? null } };
  } else if (outcome && !filed && unvouchedFeedFigures(symbol, currency, outcome.row, today)) {
    // 0139 reopened: a non-dollar feed figure the release hasn't settled (CM CA$2.624576 vs C$2.58) is never shown or
    // graded: the sheet says what the calendar row says, figures pending.
    outcome = reportOutcome({ ...outcome.row, eA: null, rA: null }, today, nowMin);
    // 0157: a company-dated report stays reported (the company said it was out that day), its figures pending.
    if (recentReport?.said && outcome?.kind === "results-pending") outcome = { kind: "reported", row: outcome.row };
  }
  // 0083: fail closed. A figure-less feed day whose Nasdaq contest can't be ruled out isn't stated as a missed report.
  let checking: DayRow | null = null;
  if (outcome?.kind === "results-pending" && (outcome.row.date === today ? todayStanding?.k === "checking" : skipChecking)) { checking = outcome.row; outcome = null; }
  // 0140: the report's actual in another currency from its estimate (the calendar's cached VinFast row, in dong) is
  // shown in that currency and never graded, never put in the dollar history.
  const outAc = outcome ? actualCurrency(symbol, outcome.row, currency) : undefined;
  const reported = outcome?.kind === "reported" ? outcome.row : null;
  const reportedUsd = usd && outAc === undefined;
  // 0158 bounce 1: a calendar row on Nasdaq's own pair (`pr: "n"`, no separate Nasdaq actual) is one source's figures, so the
  // card, the Read and the history row grade it as the calendar does (THO $0.17 → $0.03), never as a mix of feeds.
  const reportedSame = !!reported && reportedUsd && reported.pr === "n" && reported.nA === undefined;
  const duePending = outcome?.kind === "results-pending" ? outcome.row : null;
  // 0182: the skipped quarter has no feed row anywhere (no passed day, so not 0038's overdue) and its usual day is still
  // ahead (GS: December quarter, feed's next is April's Q1): it's the next report, date not found yet. Never the projection.
  // 0187: Nasdaq's day calendar lists the company between its newest report and the feed's next row: the skipped quarter is
  // still ahead (KBH on its usual day, listed Dec 22), so it stays the next report inside undatedQuarter's lag window.
  const skipListed = (!!nextE || !!feedless) && !!nqWin?.idx?.[symbol]?.some((l) => l.d > (cadence[0] ?? "") && (l.d > today || (l.d === today && !sessionPassed(l.h, nowMin))) && (!nextE || l.d < nextE.date));
  // Review: only a warm window can say so (the ticker path never builds one), so a cold colo still goes quiet in the lag window.
  const undatedSkip = (skip || feedless) && !nextE?.source && !skipRow && !pending && !companyDated && !skipContested && !reported && !duePending && !checking
    ? ((u) => (fromFiled && u && !u.lastYear ? null : u))(undatedQuarter(skip ?? feedless, cadence, today, sameQ?.d, skipListed)) : null; // review: filed days alone never date a habit-less expectation
  // 0185: an early projection (below, before the report-day states) is the next report with no date.
  const early = !undatedSkip && !reported && !duePending && !checking ? earlyNext ?? earlySkip : null;
  const earlyOf = !early ? null : earlyNext ? { quarter: nextE!.quarter, year: nextE!.year } : { quarter: skip!.quarter, year: skip!.year };
  const earlyEst = !early ? undefined : earlyNext ? nextE! : { epsEstimate: skipRow?.eE ?? null, revenueEstimate: skipRow?.rE ?? null };
  if (early) pending = null;
  const undated: { quarter: number; year: number; expected: string; lastYear?: string; around?: string; late?: true; early?: true } | null = undatedSkip
    ?? (early && earlyOf ? { ...earlyOf, expected: early.expected, lastYear: early.lastYear, around: early.around, early: true, ...(early.late ? { late: true as const } : {}) } : null);
  // What the sheet calls "next": after a same-day report, the following quarter (if the feed lists one).
  const upNext = reported && nextE && reported.date === nextE.date
    ? cal.filter((e) => e.date > today && !(e.quarter === nextE.quarter && e.year === nextE.year)).sort((a, b) => cmp(a.date, b.date))[0]
    : duePending || checking ? undefined
    // 0078: the skipped quarter's contested feed day stays the "next" report, with Nasdaq's day named.
    : skipContested && skipRow ? { date: skipRow.d, hour: skipRow.h ?? "", quarter: skip!.quarter, year: skip!.year, epsEstimate: skipRow.eE ?? null, revenueEstimate: skipRow.rE ?? null }
    : undated ? undefined
    : nextE;
  // 0185: an early projection's estimate is still that quarter's consensus (unlike 0182's skipped quarter, whose feed row is
  // the following quarter's), so the sheet keeps quoting it with no date.
  const estNext = upNext ?? earlyEst;
  // 0086: after a same-day report, the following quarter's projection is checked against the report just out.
  if (reported && upNext && upNext !== nextE) settleProjected(upNext, settledOn(reported.date) ?? reported.hour);

  // 0057: a dated row's own session, else the habit. A company-dated row (override) without a session is unknown:
  // never filled from a feed's guess.
  // 0060: under a contested session, a feed row's own session is that same feed's word, so the inferred habit stands.
  const ownSession = (row: { date?: string; hour?: string; source?: unknown }): Session => settledOn(row.date) ?? (row.source ? ((row.hour || "") as Session) : contested ? habit : (row.hour as Session) || habit);
  // Past prints: Nasdaq gives report dates; Finnhub gives estimate/actual. Join on order (both newest-first).
  // Finnhub figures only fill gaps when they're in dollars too.
  const history: Reaction[] = [];
  // 0058: each row's actual as Finnhub reports it (the company's measure, the basis of Finnhub's upcoming estimate).
  const fhActual = new Map<Reaction, number | null>();
  const offBasisLast = new Set<Reaction>(); // 0194: settled reported rows with no bar: no "versus last quarter" in The Read
  // 0245: rows whose pair our own settled sources or the report just out supply: a repeat of one blanks only the other row.
  const verifiedRows = new Set<Reaction>();
  const nqSplitActual = new Map<Reaction, number>(); // 0152 (a): Nasdaq's actual where 0147 put the feed's pair in its place
  const keep = (h: Reaction, fa: unknown) => { fhActual.set(h, typeof fa === "number" && Number.isFinite(fa) ? fa : null); return h; };
  const reportedOn = (r: any) => { const [mm, dd, yy] = String(r.dateReported).split("/"); return `${yy}-${(mm ?? "").padStart(2, "0")}-${(dd ?? "").padStart(2, "0")}`; };
  const recent = rows.slice(0, 8);
  // 0096: Finnhub's quarter for each row (CRWD "Jul 2026" ↔ "2026-09-30", fiscal Q2 2027), checked against the
  // calendar's own fiscal numbering for this company.
  const anchor = nextE ?? lastE ?? null;
  const fhQuarter = matchQuarters(recent.map((r: any) => ({ key: periodKey(r.fiscalQtrEnd), reported: reportedOn(r) })), surprises, anchor);
  // 0096: rows whose pair is Nasdaq's alone (no Finnhub figure for the quarter), for the basis check below.
  const nasdaqOnly = new Set<Reaction>();
  // 0141: rows judged on Nasdaq's own pair (0094), so a card built from one is judged the same way.
  const sameRows = new Set<Reaction>();
  // 0157 bounce 1 review: rows set aside by 0147 (an actual the company may never have printed): never a headline card.
  const splitRows = new Set<Reaction>();
  // 0120: the calendar's last row is Nasdaq's report when it's within a few days (URBN: the feed's Nov 23, Nasdaq's
  // Nov 24), so a misdated feed row still lends its figures and never leaves Nasdaq's pair alone for 0096's test.
  // Review: only Nasdaq's newest row may match off-date (a late filer's two reports days apart never share one
  // quarter's figures).
  const newestNq = recent.length ? reportedOn(recent[0]) : "";
  // 0053: the months a quarter covers, counted from Nasdaq's newest report (never the feed's fiscal year).
  // Review: the feed's own quarter number for Nasdaq's newest report (its matched quarter, or the calendar row of the
  // same report) makes the count exact; without one the gap between report days is rounded.
  const nqSeq = (() => {
    if (!recent.length) return {};
    const f = fhQuarter[0];
    if (f && Number.isInteger(f.quarter) && Number.isInteger(f.year)) return { quarter: f.quarter, year: f.year };
    const row = [reported, lastE, nextE].find((r) => r && Math.abs(daysApart(r.date, newestNq)) <= 3);
    return row ? { quarter: row.quarter, year: row.year } : {};
  })();
  const qAnchor = recent.length ? { key: periodKey(recent[0].fiscalQtrEnd), reported: newestNq, ...nqSeq } : null;
  const endOf = (date: string, q?: { quarter?: unknown; year?: unknown }) => periodEndOf(qAnchor, date, q);
  const periodOf = (quarter: number, year: number, date: string) => periodWords(endOf(date, { quarter, year })) || `Q${quarter}`;
  // 0161: a company-dated last report with no snapshot whose `symbol=` copy has no actual yet: the calendar's cached row
  // for that day may hold the feed's own actual (AVGO's $3.91), which keeps the feed's pair from `movedPair` below.
  const lastCalRow = usd && lastE?.source && lastE.epsActual == null && lastSnap == null && typeof lastE.date === "string"
    ? ((await cachedDayRows(lastE.date).catch(() => null)) ?? []).find((x) => x.s === symbol && !x.ns) ?? null : null;
  const isLast = (date: string) => !!lastE && (lastE.date === date
    || (date === newestNq && (lastE.epsActual != null || lastE.epsEstimate != null) && Math.abs(daysApart(lastE.date, date)) <= 3));
  recent.forEach((r, i) => {
    const date = reportedOn(r);
    // One consensus per quarter: Finnhub's (the calendar's) when we have it for this quarter, else Nasdaq's.
    const f = !usd ? undefined
      : isLast(date) && lastE.epsEstimate != null ? { estimate: lastE.epsEstimate, actual: lastE.epsActual ?? calendarFeedActual(lastCalRow, parseFloat(String(r.eps))) }
      // 0096 review: a matched Finnhub quarter whose actual agrees with Nasdaq's is the same basis, so Nasdaq's own
      // pair stands (0094's turnarounds, KSS/M): Finnhub's estimate may have been revised after the print. Finnhub's
      // pair only takes over when the actuals are on different bases (CRWD $0.01 against $0.31).
      : fhQuarter[i] && sameActual(parseFloat(String(r.eps)), typeof fhQuarter[i]!.actual === "number" ? fhQuarter[i]!.actual as number : null) ? undefined
      : fhQuarter[i];
    // That date's own session when the calendar has it, else the habit; unknown stays unknown (move "—").
    const session: Session = settledOn(date) ?? (lastE && lastE.date === date ? ownSession(lastE) : habit);
    const move = reactionMove(session, date, closeOn);
    const nq = { estimate: r.consensusForecast, actual: r.eps, surprisePct: r.percentageSurprise };
    let pick = pickConsensus(nq, f, isLast(date) ? lastSnap : null);
    // 0158: a company-dated report the feed has no actual for, and no pre-report snapshot: the calendar fills its row
    // with Nasdaq's pair (0097's `fillMovedFigures`), so the sheet reads that pair too, never the feed's estimate against
    // Nasdaq's actual. A feed estimate that isn't Nasdaq's figure leaves it ungraded on both ("basis differs").
    // 0161: only when the feed has no actual for the report anywhere (the calendar's cached row included): a known feed
    // actual keeps the feed's pair, as for a report the company didn't date (AVGO $3.91, never Nasdaq's unprinted $3.60 alone).
    const movedPair = usd && isLast(date) && !!lastE.source && lastSnap == null && lastE.epsActual == null && f != null && (lastE.epsEstimate == null || f.actual == null) && Number.isFinite(parseFloat(String(r.eps)));
    // Review: with no feed estimate, `f` is the `stock/earnings` quarter (always an actual): that branch stays as 0158 had it.
    if (movedPair) pick = pickConsensus(nq, undefined);
    const movedOff = movedPair && moveEstimatesDisagree(typeof f?.estimate === "number" ? f.estimate : null, Number.isFinite(parseFloat(String(nq.estimate))) ? parseFloat(String(nq.estimate)) : null);
    // 0049: an actual on another basis from its estimate gets no surprise; Nasdaq's consensus stands in when it matches.
    const nE = typeof r.consensusForecast === "number" ? r.consensusForecast : parseFloat(r.consensusForecast);
    // 0120: Finnhub's pair that can't be judged (KSS −$0.0017 → $0.32) beside the same actual in Nasdaq's table: Nasdaq's
    // own pair (−$0.01 → $0.32, 0094's turnaround) is one table's figures, so it's judged instead of "basis differs".
    // Attempt 2 (live): Finnhub often has the estimate but not the actual yet, so its "pair" is its estimate against
    // Nasdaq's actual, a mix of feeds: Nasdaq's own pair stands then too.
    if (pick.source === "finnhub" && (f?.actual == null || sameActual(parseFloat(String(r.eps)), typeof f.actual === "number" ? f.actual : null))
      && epsVerdict({ eA: pick.epsA, eE: pick.epsE, nE: Number.isFinite(nE) ? nE : null, reit }).v === "not-comparable") pick = pickConsensus(nq, undefined);
    // 0147: the feeds' actuals for this report are two figures, though inside sameActual's band (CHWY: Nasdaq $0.16,
    // Finnhub $0.20 = the company's GAAP diluted). Nasdaq's pair is then only judged when it isn't a miss: a miss on a
    // figure the company never printed is out. Finnhub's actual is on its own estimate's basis (0058), so its whole pair
    // stands in ($0.18 → $0.20); with no Finnhub estimate the report reads "basis differs". Both-beat splits keep
    // Nasdaq's pair (0136: the history stays one source and the Read names both actuals).
    const fq = usd ? f ?? fhQuarter[i] : undefined; // review: never a home-currency pair for a dollar row
    const fqA = typeof fq?.actual === "number" ? fq.actual : null;
    let splitOut = false;
    // 0152 (a): the actual Nasdaq printed for a report whose pair the feed's replaced (GOOGL: $2.12 beside $2.67), so
    // The Read names the second source's figure, which the history row no longer shows.
    let nqSplitA: number | null = null;
    if (fq && pick.epsA != null && pick.epsA === parseFloat(String(r.eps)) && feedActualsSplit(pick.epsA, fqA) && pick.surprisePct != null && pick.surprisePct < 0) {
      const fh = pickConsensus({ estimate: null, actual: null, surprisePct: null }, fq, isLast(date) ? lastSnap : null);
      if (fh.epsE != null && fh.epsA === fqA) { pick = fh; nqSplitA = parseFloat(String(r.eps)); }
      else splitOut = true;
    }
    // 0094: Nasdaq's estimate with Nasdaq's own actual is one table's pair: a turnaround is judged, not "basis differs".
    const sameSource = pick.source === "nasdaq" && pick.epsA != null && pick.epsA === parseFloat(String(r.eps));
    const h = keep(judgeReaction({ date, session, period: r.fiscalQtrEnd, epsE: pick.epsE, epsA: pick.epsA, surprisePct: pick.surprisePct, move } as Reaction, Number.isFinite(nE) ? nE : null, reit, undefined, sameSource), f ? f.actual : fhQuarter[i]?.actual);
    // 0120: the feed's own estimate for this report on Nasdaq's basis (URBN $1.5312 vs $1.53) vouches for Nasdaq's
    // pair, so it isn't Nasdaq's alone for 0096's test; one on another basis (CRWD $0.29 vs $0.05) doesn't.
    // Attempt 3: sameActual's near-zero rule too (KSS −$0.0017 vs −$0.01, both a cent from zero: one consensus).
    // Review: never across zero (an adjusted +$0.03 beside a GAAP −$0.01 is two bases, however close).
    const fE = typeof f?.estimate === "number" ? f.estimate : null, qE = Number.isFinite(nE) ? nE : null;
    const vouched = f != null && sameActual(fE, qE) && Math.sign(fE!) * Math.sign(qE!) >= 0;
    if (sameSource) sameRows.add(h);
    if (sameSource && f?.actual == null && fhQuarter[i]?.actual == null && !vouched) nasdaqOnly.add(h);
    // 0138 fix: the company's release headlines this report's EPS on another basis from Nasdaq's pair (the override's
    // `basis: "differs"`, the calendar's `ob`), so the sheet never grades it either (CRDO: $1.03 → $0.86 read −16.5%).
    if (isLast(date) && lastE.offBasis && h.epsA != null) Object.assign(h, { surprisePct: null, basis: "differs" as const });
    if (splitOut && h.epsA != null) { Object.assign(h, { surprisePct: null, basis: "differs" as const }); splitRows.add(h); }
    if (movedOff && h.epsA != null) Object.assign(h, { surprisePct: null, basis: "differs" as const });
    // 0152: a dollar report the company's release settled (`data/settled-figures.json`) is that pair here too, whatever
    // either feed said: EIX's Finnhub $0.14 put "versus $0.14 last quarter" in The Read beside the release's core $1.92.
    // The calendar (applySettledFigures) and the non-dollar sheets (0139) already read the file.
    const filedH = usd ? settledNearDay(symbol, date, today) : undefined;
    if (filedH && filedH.currency === currency) {
      sameRows.delete(h); nasdaqOnly.delete(h); // review: the replaced row is no evidence for 0096's basis test
      const { basis: _b, ...rest } = h as Reaction & { basis?: "differs" };
      const hp = printedOf(filedH); // 0162: the release's printed figure beside the graded one (the row's title says it)
      const settledRow = keep(judgeReaction({ ...rest, epsE: filedH.est, epsA: filedH.eps, surprisePct: filedH.eps === null ? null : surprisePct(filedH.est, filedH.eps), ...(hp ? { printed: hp.printed, excludes: hp.excludes } : {}), ...(filedH.unprinted ? { unprinted: filedH.unprinted } : {}) } as Reaction, null, reit, undefined, true), filedH.eps);
      // 0194 review: a reported (GAAP) figure with no bar on its basis isn't on the feed estimate's basis (NTRS: $3.40 holds
      // one-time gains; the feed's $3.13 next bar excludes them), so The Read never sets the two side by side.
      if (filedH.basis === "reported" && filedH.est === null) offBasisLast.add(settledRow);
      history.push(settledRow); verifiedRows.add(settledRow);
      return;
    }
    // 0227: our committed settled day for this report (`data/settled-days.json`, the snapshot bar and an actual) is the
    // pair the calendar serves. A feed actual more than a cent away from it is another figure (LEN: Nasdaq's $0.75 beside
    // the calendar's and the 8-K's $0.79, which also pushed 1.5028 / 0.75 past the 2× off-basis cutoff, so a 47% miss
    // read "basis differs"). The row takes the calendar's pair and is judged by the normal rules.
    const dayPair = usd ? settledDayPair(SETTLED_DAYS, symbol, date, today) : null;
    if (dayPair && (h.epsA == null || Math.abs(h.epsA - dayPair.eA) > 0.01 + 1e-9)) {
      sameRows.delete(h); nasdaqOnly.delete(h); // review: the replaced row is no evidence for 0096's basis test
      const { basis: _b, ...rest } = h as Reaction & { basis?: "differs" };
      const own = keep(judgeReaction({ ...rest, epsE: dayPair.eE, epsA: dayPair.eA, surprisePct: surprisePct(dayPair.eE, dayPair.eA) } as Reaction, null, reit), dayPair.eA);
      if (isLast(date) && lastE.offBasis) Object.assign(own, { surprisePct: null, basis: "differs" as const });
      history.push(own); verifiedRows.add(own);
      return;
    }
    if (nqSplitA != null && Number.isFinite(nqSplitA)) nqSplitActual.set(h, nqSplitA);
    history.push(h);
  });
  // 0096: Nasdaq's own pairs on a GAAP-style basis (SNOW, ZS, CRWD, ASAN) beside an adjusted next estimate: not a
  // beat record. The test reads every Nasdaq actual in the table, also the quarters Finnhub covers, and Finnhub's own actuals where it has them. Those
  // rows read "basis differs" instead of turning real beats into misses.
  const nextEst = duePending ? duePending.eE : checking ? checking.eE : pending ? pending.eE : estNext?.epsEstimate;
  // 0123 review: with the phantom next dropped (ZS's Dec 2) or moved onto the report day by a company date, the feed's
  // newest estimate is still the evidence of its basis; without it Nasdaq's GAAP-style pairs (ZS 0.12 → −0.03) would be
  // judged instead of reading "basis differs" (0096).
  const basisEst = nextEst ?? [...cal].filter((e) => typeof e.epsEstimate === "number").sort((a, b) => cmp(b.date, a.date))[0]?.epsEstimate;
  // 0121: a degraded build with no Finnhub estimate at all can't test Nasdaq's basis (UPST's 0.23 → 0.40 read +74%).
  if (usd && !reit && nasdaqOnly.size && ((fhDown && nextEst == null) || nasdaqHistoryOffBasis(recent.map((r: any) => parseFloat(String(r.eps))), basisEst, recent.map((r: any, i) => ({ nq: Number.isFinite(parseFloat(String(r.eps))) ? parseFloat(String(r.eps)) : null, fh: typeof fhQuarter[i]?.actual === "number" ? fhQuarter[i].actual : null }))))) {
    for (const h of nasdaqOnly) Object.assign(h, { surprisePct: null, basis: "differs" as const });
  }
  // Fall back to Finnhub's four quarters if Nasdaq was unreachable.
  if (!history.length && surprises?.length && usd) {
    // Finnhub gives the quarter, not the day it was reported (0046): never show a quarter-end as a report date.
    // The quarter the calendar dated comes in just below, with its date.
    // 0206: the rest are dated from the company's filings and our settled days (shared/pastDates.ts), so the moves
    // survive a Nasdaq outage; a quarter no source dates (or two candidates leave ambiguous) is labelled by quarter only.
    const lastIn = !!lastE && lastE.epsActual != null;
    const dateSrc = { settled: SETTLED, days: SETTLED_DAYS, filed: REPORT_DATES, habit, extra: cal.filter((e) => e.date < today && (e.epsActual != null || e.revenueActual != null)).map((e) => e.date as string) };
    const undated: string[] = [], untimed: string[] = [], periods: string[] = [];
    // Bounce 1: aligned by order from the calendar's last report (or the newest known day), never by the feed's `period`.
    const feedRows = surprises.slice(0, 4);
    // 0216 bounce 1: a feed that stopped covering the company (HUT: its quarters end at Sep 2024, its 8-Ks run to Nov 2026)
    // can't be paired with any report day. The company's own report days stand alone: their moves are real, the EPS is
    // unknown ("—"), and the note says why, never a 2024 figure beside a 2026 move.
    const stale = !lastIn ? staleFeedDays(symbol, feedRows, dateSrc, today) : null;
    if (stale) {
      const untimedDays: string[] = [];
      for (const pd of stale) {
        if (history.some((h) => h.date.length === 10 && Math.abs(daysApart(h.date, pd.date)) <= 3)) continue;
        const session: Session = settledOn(pd.date) ?? pd.session ?? habit;
        if (!session && !closedDayReport(pd.date)) untimedDays.push(pd.date); // 0241: a closed-day report moves either way
        // Review: the bar's label is the report day ("Nov 4"), never a month that would read as a quarter-end.
        const label = fmtDay(pd.date, { month: "short", day: true });
        history.push(keep(judgeReaction({ date: pd.date, session, period: label, epsE: null, epsA: null, surprisePct: null, move: reactionMove(session, pd.date, closeOn) } as Reaction, null, reit), null));
      }
      // Review: said whenever the path fires (Nasdaq may answer with an empty table instead of failing).
      const n = history.length, through = periodWords(String(feedRows[0]?.period ?? "").slice(0, 7));
      const notes = [
        `${through ? `Our earnings feed stops at the quarter ending ${through}, so EPS` : "EPS"} for ${n > 1 ? `its last ${n} reports` : "its last report"} reads "—".${untimedDays.length ? "" : " The price moves are real."}`,
        ...(untimedDays.length ? [`Report ${untimedDays.length > 1 ? "times" : "time"} for ${untimedDays.join(", ")} unknown — ${untimedDays.length > 1 ? "their moves" : "its move"} skipped.`] : []),
      ];
      const at = warnings.indexOf(PAST_DATES_DOWN);
      if (at >= 0) warnings.splice(at, 1, ...notes);
      else warnings.push(...notes);
    }
    // 0230: a report the company itself labelled (its date notice, or the release we settled) may sit a year off the feed's
    // labels (KB Home: "Q4 2026" after the feed's "Q3 2025"); dateQuarters then checks the feed's own quarter-ends.
    const ownOv = activeOverrides(OVERRIDES, today)[symbol];
    const ownLabel = (a: { date: string; quarter?: unknown; year?: unknown }) => typeof a.quarter === "number" && typeof a.year === "number"
      && ((!!ownOv && Math.abs(daysApart(ownOv.date, a.date)) <= 3 && ownOv.quarter === a.quarter && ownOv.year === a.year)
        || !!FIGURES[symbol]?.some((x) => x.date <= today && Math.abs(daysApart(x.date, a.date)) <= 3 && x.quarter === a.quarter && x.year === a.year));
    let pds = stale ? [] : dateQuarters(symbol, feedRows, dateSrc, today, { last: lastIn ? { date: lastE.date, quarter: lastE.quarter, year: lastE.year, epsActual: lastE.epsActual } : null, next: nextE ? { date: nextE.date, quarter: nextE.quarter, year: nextE.year } : null, ownLabel });
    // 0218: the report that's just out (PAYX the morning after its Dec 22 release: no calendar actual yet, the feed still
    // ends at the quarter before, the dates file not refreshed) anchors the chain as the quarter after the feed's newest.
    if (!stale && !lastIn && pds.every((x) => !x) && reported && /^\d{4}-\d{2}-\d{2}$/.test(String(reported.date))) pds = dateQuarters(symbol, feedRows, dateSrc, today, { next: { date: reported.date, quarter: reported.quarter, year: reported.year, epsActual: reportedUsd ? reported.eA : null }, ownLabel });
    // 0206: with no calendar report to anchor on (HD: its last report is past the feed's month, its next not listed yet),
    // our own committed report day with its actual anchors the chain instead.
    const own = !stale && !lastIn && pds.every((x) => !x) ? settledAnchor(symbol, SETTLED_DAYS, today) : null;
    if (own) pds = dateQuarters(symbol, feedRows, dateSrc, today, { last: own });
    // 0216: with no anchor at all (RTX: undated next, no settled day; DPZ: its next 132 days on), the committed filing
    // days anchor themselves when the feed's newest calendar quarter ended 1–95 days before the newest one.
    const filed = !stale && !lastIn && pds.every((x) => !x) ? filedAnchor(symbol, feedRows, dateSrc, today, nextE ? { date: nextE.date, quarter: nextE.quarter, year: nextE.year } : null) : null;
    if (filed) pds = dateQuarters(symbol, feedRows, dateSrc, today, { last: filed });
    for (const [fi, f] of (stale ? [] : feedRows).entries()) {
      if (lastIn && lastE.quarter === f.quarter && lastE.year === f.year) continue;
      // 0053: never the feed's fiscal year ("Q3 2027" for a quarter HD calls fiscal 2026), and Finnhub's `period` is a
      // calendar quarter-end for offset fiscal years, so with Nasdaq unreachable a row is named by its number alone.
      const label = f.quarter ? `Q${f.quarter}` : `Quarter to ${String(f.period).slice(0, 7)}`; // never a bare YYYY-MM-DD
      // A day an earlier row already holds is that row's report, never a second quarter's.
      let pd = pds[fi];
      if (pd && history.some((h) => h.date.length === 10 && Math.abs(daysApart(h.date, pd!.date)) <= 3)) pd = null;
      periods.push(String(f.period ?? "").slice(0, 7));
      if (!pd) undated.push(label + "\u0000" + periods[periods.length - 1]);
      // That day's settled session, else the 8-K's pre-open acceptance (0127), else the habit, as for Nasdaq's days.
      const session: Session = !pd ? "" : settledOn(pd.date) ?? (pd.session ?? (lastE && lastE.date === pd.date ? ownSession(lastE) : habit));
      // 0227: a dated quarter whose committed settled day holds another actual reads the calendar's pair, as above.
      const dp = pd && usd && !settledNearDay(symbol, pd.date, today) ? settledDayPair(SETTLED_DAYS, symbol, pd.date, today) : null; // the release's own figure (0152) wins
      const own = dp && (typeof f.actual !== "number" || Math.abs(f.actual - dp.eA) > 0.01 + 1e-9) ? dp : null;
      // 0230: the release settled for the day this quarter takes is its pair, as on Nasdaq's path, even where the feed's
      // label didn't match the entry's (KB Home's feed calls Q1 FY26 "Q1 2025": its $0.56 beside the 8-K's $0.52).
      const rel = pd && usd ? settledNearDay(symbol, pd.date, today) : undefined;
      const relHp = rel && rel.currency === "USD" ? printedOf(rel) : undefined; // 0162: the printed figure beside a graded one
      if (rel && rel.currency === "USD" && !(rel.eps === f.actual && rel.est === f.estimate)) {
        Object.assign(f, { actual: rel.eps, estimate: rel.est, surprisePercent: rel.eps === null ? null : surprisePct(rel.est, rel.eps) });
        OFF_BASIS_FEED.delete(f); UNPRINTED_FEED.delete(f); // review: no flag left from a label-matched entry
        if (rel.basis === "reported" && rel.est === null) OFF_BASIS_FEED.add(f);
        if (rel.unprinted) UNPRINTED_FEED.set(f, rel.unprinted);
      }
      const row = keep(judgeReaction({ date: pd ? pd.date : label, session, period: label, epsE: own ? own.eE : f.estimate, epsA: own ? own.eA : f.actual, surprisePct: own ? surprisePct(own.eE, own.eA) : f.surprisePercent, move: pd ? reactionMove(session, pd.date, closeOn) : null, ...(UNPRINTED_FEED.has(f) ? { unprinted: UNPRINTED_FEED.get(f) } : {}), ...(relHp && !own ? { printed: relHp.printed, excludes: relHp.excludes } : {}) } as Reaction, null, reit), own ? own.eA : f.actual);
      // Review: a dated report whose session nothing settles has no move either, and the note says so.
      if (pd && !session && !closedDayReport(pd.date)) untimed.push(label + "\u0000" + periods[periods.length - 1]);
      if (OFF_BASIS_FEED.has(f) && !own) offBasisLast.add(row);
      if (own || (rel && rel.currency === "USD")) verifiedRows.add(row);
      history.push(row);
    }
    // 0206: the partial note names only the quarters still undated (none: no note). Review: labels carry no year (0053),
    // so a repeated "Q3" is named by its quarter-end month instead.
    const labels = [...undated, ...untimed].map((x) => x.split("\u0000")[0]);
    const name = (xs: string[]) => xs.map((x) => { const [l, pm] = x.split("\u0000"); return labels.filter((y) => y === l).length > 1 && pm ? `the quarter to ${pm}` : l; }).join(", ");
    // 0244 bounce 1: two results filings closer than a quarter are why a row is undated. 0248: the chain now goes on past a
    // pair it can't settle, so the pair may sit between dated rows (`undatedPair`).
    const pairWords = () => {
      const datedDays = history.filter((h) => h.date.length === 10).map((h) => h.date);
      const pair = undatedPair(symbol, dateSrc, today, datedDays, !!history[0] && history[0].date.length !== 10);
      if (!pair) return "";
      const md = (d: string) => fmtDay(d, { month: "short", day: true });
      return ` We have two possible report days ${daysApart(pair[0], pair[1])} days apart (${md(pair[0])} and ${md(pair[1])}) and can't tell which one was the report.`;
    };
    const at = warnings.indexOf(PAST_DATES_DOWN);
    if (at >= 0) {
      const notes = [
        ...(undated.length ? [`Report ${undated.length > 1 ? "dates" : "date"} for ${name(undated)} unavailable — ${undated.length > 1 ? "their moves" : "its move"} skipped.${pairWords()}`] : []),
        ...(untimed.length ? [`Report ${untimed.length > 1 ? "times" : "time"} for ${name(untimed)} unknown — ${untimed.length > 1 ? "their moves" : "its move"} skipped.`] : []),
      ];
      warnings.splice(at, 1, ...notes);
    }
  }
  // A print reported in the last ~40 days might be on Finnhub's calendar before Nasdaq's table catches up.
  // 0087: not the report that's just out: its judged row (below) heads the history instead of the feed's revised estimate.
  if (usd && lastE && lastE.epsActual != null && !history.some((h) => h.date === lastE.date || isLast(h.date)) && !(reported && Math.abs(daysApart(reported.date, lastE.date)) <= 3)) {
    const session: Session = ownSession(lastE);
    // 0227 (live): the calendar row's feed actual (LEN's $0.75) beside our committed settled day's $0.79 reads the
    // settled pair, as the Nasdaq and fallback paths do; the release's own figure (0152) still wins.
    const dp = !settledNearDay(symbol, lastE.date, today) ? settledDayPair(SETTLED_DAYS, symbol, lastE.date, today) : null;
    const own = dp && Math.abs(lastE.epsActual - dp.eA) > 0.01 + 1e-9 ? dp : null;
    const est = own ? own.eE : lastSnap ?? lastE.epsEstimate;
    const act: number = own ? own.eA : lastE.epsActual;
    const row = keep(judgeReaction({ date: lastE.date, session, period: periodOf(lastE.quarter, lastE.year, lastE.date), epsE: est, epsA: act, surprisePct: est ? ((act - est) / Math.abs(est)) * 100 : null, move: reactionMove(session, lastE.date, closeOn) } as Reaction, null, reit), act);
    if (OFF_BASIS_FEED.has(lastE) && !own) offBasisLast.add(row);
    if (own) verifiedRows.add(row);
    history.unshift(row);
  }

  // 0039: the report that's out heads the history until Nasdaq lists it. Non-dollar figures stay off the
  // dollar table ("—"); the move waits for a settled post-report close.
  if (reported && !history.some((h) => Math.abs(daysApart(h.date, reported.date)) <= 3)) {
    // A company-dated report with no stated session stays unknown, whatever the cached feed row says (LESSONS 2026-11-10).
    // 0157: a report the company dated keeps the company's session (none, if it named none), as `ownSession` does for its row.
    const rs: Session = settledOn(reported.date) ?? (recentReport?.said ? (reported.hour as Session) : nextE?.source && !nextE.hour && reported.date === nextE.date ? "" : ownSession(reported));
    // 0241 review: a closed-day report reacts on the first trading day after it, so its move waits for that day's close.
    const settled = tradingDaysSince(reported.date, today) >= ((rs === "bmo" || rs === "dmh") && !closedDayReport(reported.date) ? 1 : 2);
    history.unshift(keep(judgeReaction({
      date: reported.date, session: rs, period: periodOf(reported.quarter, reported.year, reported.date),
      epsE: reportedUsd ? reported.eE : null, epsA: reportedUsd ? reported.eA : null, surprisePct: reportedUsd ? surprisePct(reported.eE, reported.eA) : null,
      move: settled ? reactionMove(rs, reported.date, closeOn) : null,
    } as Reaction, reportedUsd ? reported.nE : null, reit, reportedUsd ? reported.nA : undefined, reportedSame), reportedUsd ? reported.eA : null));
    verifiedRows.add(history[0]); // 0245: the just-out pair is the card's and The Read's; a repeat blanks the older row
    // 0158: the calendar row's `ob` (Nasdaq's pair beside a feed estimate that isn't its figure) reads "basis differs" here too.
    if (reportedUsd && reported.ob && history[0].epsA != null) Object.assign(history[0], { surprisePct: null, basis: "differs" as const });
  }

  // 0100: a non-dollar reporter's newest report takes the calendar's own-currency pair (one report, one answer), and
  // Nasdaq's older dollar pairs count only when its newest actual matches the company's figure in dollars.
  if (!usd && history.length) {
    const top = history.find((h) => h.date.length === 10);
    // The calendar's own cached row (the same pair /api/calendar serves for that day).
    // 0139 bounce 2: a report the company's release settled takes that pair, from no cache at all (a colo whose cached
    // day is cold, or holds Nasdaq's dollar pair, used to leave CIBC's US$1.73 → 1.84 "beat" at the top).
    const filedTop = top ? settledNearDay(symbol, top.date, today) : undefined;
    const calRow = filedTop ? settledNear(filedTop, symbol) : top ? await calendarRowNear(symbol, top.date) : null;
    if (top && calRow && calRow.eE != null && calRow.eA != null && !(calRow.ec && calRow.ec !== currency) && actualCurrency(symbol, calRow, calRow.ec ?? currency) === undefined) {
      // A just-reported row has no Nasdaq actual to test, so no rate is needed (and Yahoo isn't asked).
      const perUsd = top.epsA == null ? null : await fxPerUsd(currency, periodEnd(top.period) ?? top.date, symbol, ctx);
      const next = companyCurrencyPairs(history, calRow, currency, perUsd, (h) => judgeReaction(h, null, reit), symbol);
      next.forEach((h, i) => { if (h !== history[i]) keep(h, h.cur ? null : fhActual.get(history[i]) ?? null); });
      history.splice(0, history.length, ...next);
    }
  }

  // 0245: a pair two reports share (DAL, Nasdaq down: the feed's Dec 2025 quarter carried Mar 2026's 0.5783 → 0.64) belongs to
  // one of them at most, and nothing says which: both rows read "—", leave the record and The Read, and the sheet says why.
  // Review: also cleared from the per-row actual maps, which The Read's "versus last quarter" reads.
  const repeated = blankRepeatedPairs(history, verifiedRows);
  for (const h of repeated.rows) { fhActual.set(h, null); nqSplitActual.delete(h); }
  warnings.push(...repeated.notes);

  // 0141: the feed has no row for this company at all now (`symbol=` lists future dates only, and it lists no next
  // quarter yet: PVH, DG, ULTA the day after Dec 3), so nothing above says the report is out. Nasdaq's newest row, a few
  // trading days old, is that report: the sheet leads with it as it would from the feed, never with a blank. Only a
  // dollar pair judged on one basis, and only with the feed's own quarter number for it (never guessed).
  // 0144: the same when the feed already projects the following quarter (CRM Dec 2 → "around Feb 23"): that projection
  // comes after the report just out, never instead of it. Only a later quarter, still ahead: a next row on or near the
  // report's own day is that report (0039/0123's paths), and a contested or overdue quarter keeps its own story.
  // 0172: a non-dollar report Nasdaq lists before its release is settled here: the card's estimate is the bar the calendar
  // row shows for that day (BIRK's €0.4793), never "no estimate" beside a row that has one. Only the estimate: the
  // figures stay pending (Nasdaq's 0.60 is a dollar conversion of the 6-K's €0.52).
  const pendingBar = !usd && !reported && history[0]?.date === newestNq && newestNq <= today && tradingDaysSince(newestNq, today) <= JUST_DAYS && !(symbol in ADS_SHARES) && !settledNearDay(symbol, newestNq, today)
    ? await nonUsdPendingBar(symbol, newestNq, currency) : null;
  const latest = ((): { date: string; session: Session; quarter: number; year: number; eE: number | null; eA: number | null; same?: "nasdaq"; ob?: 1 } | null => {
    // A filer whose results come in another currency from its dollar estimates (0140, VinFast) keeps the calendar's own path.
    if (reported || duePending || checking || pending || skipContested || reportCur) return null;
    const top = history[0];
    if (!top || top.date !== newestNq || top.date > today) return null;
    if (upNext && (upNext.date <= today || daysApart(top.date, upNext.date) < SAME_REPORT_AFTER.max || (upNext.quarter === nqSeq.quarter && upNext.year === nqSeq.year))) return null;
    if (tradingDaysSince(top.date, today) > JUST_DAYS) return null;
    // Review: the session only from the company's word (an 8-K settlement, or its dated notice for this report), never
    // the habit inferred from price moves or a contested memo, which `top.session` may be.
    const ov = lastE?.source && Math.abs(daysApart(lastE.date, top.date)) <= 3 ? ((lastE.hour || "") as Session) : "";
    if (!usd) {
      // 0144: a non-dollar filer's card is the company's settled figure against the settled consensus, in its currency,
      // as on the calendar; without one, figures pending. Never Nasdaq's dollar pair (CIBC US$1.73 → 1.84).
      const f = settledNearDay(symbol, top.date, today);
      if (f && f.currency === currency) return { date: f.date, session: settledOn(f.date) ?? ov, quarter: f.quarter, year: f.year, eE: f.est as number | null, eA: f.eps as number | null };
      // Review: an ADR's per-ADS dollar pair is its own basis (0100 keeps it in the history), so no "pending" card beside it.
      if (symbol in ADS_SHARES || !Number.isInteger(nqSeq.quarter) || !Number.isInteger(nqSeq.year)) return null;
      return { date: top.date, session: settledOn(top.date) ?? ov, quarter: nqSeq.quarter as number, year: nqSeq.year as number, eE: pendingBar, eA: null };
    }
    if (top.epsA == null || top.cur || splitRows.has(top) || !Number.isInteger(nqSeq.quarter) || !Number.isInteger(nqSeq.year)) return null;
    // 0157 bounce 1: a pair on another basis (CHWY: the feed's GAAP $0.19 bar beside Nasdaq's $0.39) still leads the sheet,
    // ungraded ("Different basis", the calendar row's `ob`), never dropped for the next-date line.
    return { date: top.date, session: settledOn(top.date) ?? ov, quarter: nqSeq.quarter as number, year: nqSeq.year as number, eE: top.epsE, eA: top.epsA, ...(top.basis ? { ob: 1 as const } : sameRows.has(top) ? { same: "nasdaq" as const } : {}) };
  })();
  // 0144 review: a non-dollar report whose figures are pending isn't judged anywhere else on the sheet either: its Nasdaq
  // dollar pair leaves the history row and the beat count, so the page never says "not in yet" beside a counted beat.
  if (latest && latest.eA == null && !usd && history[0]?.date === latest.date && !history[0].cur) history[0] = { ...history[0], epsA: null, epsE: null, surprisePct: null };
  // 0151: counted by the chips' half-percent rule (`historyTone`): an in-line report is neither a beat nor a miss.
  const record = beatRecord(history);
  // 0121: a degraded build can't confirm the record (no Finnhub pairs): none, never a different count from a good read.
  // 0157: a report just out whose figures aren't in yet (lululemon the day after): it heads the history with no pair (0039),
  // so the record is the reports before it and says so, and The Read never calls the older row "last quarter".
  const justOut = reported && tradingDaysSince(reported.date, today) <= JUST_DAYS ? reported : null;
  const unlisted = justOut && justOut.eA == null && !history.some((h) => h.date.length === 10 && Math.abs(daysApart(h.date, justOut.date)) <= 3 && h.epsA != null) ? justOut : null;
  const beatRate = record.total && !fhDown && surprises != null ? { beats: record.beats, total: record.total, ...(record.inLine ? { inLine: record.inLine } : {}), ...(unlisted ? { before: unlisted.date } : {}), ...(record.total === 1 ? (() => { const of = history.filter((h) => h.epsA != null).length; return of > 1 ? { of } : {}; })() : {}) } : null;
  // 0151: the setup grade's track record is beats over the reports that were a beat or a miss; in-line reports are
  // left out of it (neither), and it waits for MIN_BEAT_RECORD such reports.
  const decided = record.beats + record.misses;
  // 0096: one judged quarter (CRWD once its GAAP-style rows are set aside) isn't a habit: the setup grade's track
  // record factor waits for two.
  const moves = history.map((h) => h.move).filter((m): m is number => m != null);
  const expectedMove = typicalMove(moves); // 0088: never an average of one or two reports

  // 0098: a quarter Finnhub reports in dollars beside yuan quarters (PDD, BABA) is dropped from the bars, and the TTM
  // growth it skews is unavailable rather than an F.
  const brk = currencyBreak(quarterly, reportCur ?? currency);
  // 0101: a newest quarter in another currency also skews the quarterly price-to-book (about the ADS ratio too high).
  const noPb = dropsPb(metric?.metric, brk);
  const ungraded = [brk.growthBroken && "growth", noPb && "price-to-book"].filter(Boolean);
  if (brk.off.length) warnings.push(`${brk.off.length === 1 ? "One quarter" : `${brk.off.length} quarters`} the data feed reported in another currency ${brk.off.length === 1 ? "is" : "are"} left out of the quarterly figures${ungraded.length ? `, and ${ungraded.join(" and ")} ${ungraded.length > 1 ? "aren't" : "isn't"} graded` : ""}.`);
  const compass = metric?.metric ? compassGrade(sanitizeMetric(metric.metric, brk)) : { score: null, grade: null, factors: [] };
  const setup = chart && chart.c.length > 60
    ? setupGrade({ close: chart.c, high: chart.h, low: chart.l, beatRate: beatRate && decided >= MIN_BEAT_RECORD ? record.beats / decided : null })
    : { score: null, grade: null, factors: [], trend: "—", rsi: null, atrPct: null, from52wHigh: null };
  // 0151 review: the grade (frozen) labels its input "Beat rate"; when in-line reports are left out of it, say so on
  // the sheet, so "50%" beside "1/4 beats · 2 in line" reads as beats over beats and misses.
  if (record.inLine) setup.factors = setup.factors.map((f) => f.key !== "track" ? f : {
    ...f,
    ...(decided < MIN_BEAT_RECORD ? { why: record.total === 1 ? "Only one recent report could be graded against the estimate, so there's no beat-or-miss habit to judge." : "Its recent reports mostly came in line with the estimate, so there's no beat-or-miss habit to judge." } : {}),
    inputs: f.inputs.map((i) => (i.label === "Beat rate" ? { ...i, label: "Beat rate (in line left out)" } : i)),
  });

  let street: TickerResponse["street"] = null;
  if (recs?.length) {
    const cur = recs[0];
    const pct = (r: any) => { const t = r.strongBuy + r.buy + r.hold + r.sell + r.strongSell; return t ? ((r.strongBuy + r.buy) / t) * 100 : 0; };
    street = { buy: cur.strongBuy + cur.buy, hold: cur.hold, sell: cur.sell + cur.strongSell, period: cur.period, buyPctChange3m: recs[3] ? pct(cur) - pct(recs[3]) : null };
  }

  const name = profile?.name || U[symbol]?.n || symbol;
  // 0049: a REIT whose recent results were on another basis from the feed's estimate (FFO vs net income): its
  // upcoming estimate isn't quoted as the bar. Only on evidence: plenty of REITs' feed figures match (PLD, CCI).
  const ffo = reit && reitEstimateOffBasis(history, duePending ? duePending.eE : checking ? checking.eE : pending ? pending.eE : estNext?.epsEstimate);
  const read: string[] = [];
  // A projected date on a closed-market day isn't a date yet (0045): say so instead of stating it.
  const closed = upNext && !upNext.source && !pending ? closedDay(upNext.date) : null;
  const longDay = (d: string) => fmtDay(d, { weekday: "long", month: "short", day: true });
  const out = reported || duePending || checking || latest;
  // 0251 (bounce 1): a feed date is dated only when Nasdaq lists the report that same day (`isUnconfirmed`), as the
  // calendar row reads it (`x: "agree"` or a same-day contest, `eventProjected`). A session alone, the feed's or the
  // filings' usual time, is no evidence: J.B. Hunt and Intel carried timed placeholders 12 and 19 days out, unannounced.
  // The on-demand day read reaches further than the window, so it only counts inside it, except where Nasdaq lists the
  // filings' own time against the feed's: that contest is remembered as a lead (0104) the calendar applies, so both
  // surfaces settle on dated. Nasdaq agreeing with the feed out there leaves no memo, so the calendar can't see it: projected.
  const sheetNqLoaded = !!upNext && (!!nqNextDay || !!nqWin?.loaded.includes(upNext.date));
  let nqAgrees = !!upNext && ((upNext === nextE && nqOnNext !== undefined && (upNext.date <= windowEnd(today) || (!!filedHabit && nqOnNext === filedHabit && isContested(fhNextHour, nqOnNext)))) || upNext.hs === "n");
  // Review: Nasdaq's day not read on this request (down, or a cold colo): the calendar applies a remembered verdict for the
  // row (`applyLeads`: a lead or an unsettled contest, both a same-day listing), so the sheet counts the same memo.
  if (!nqAgrees && upNext && upNext === nextE && !upNext.source && upNext.date > today && !sheetNqLoaded && (fhNextHour === "bmo" || fhNextHour === "amc")) {
    const memos = await readLeads(env);
    nqAgrees = !!(leadFor(memos, symbol, upNext.date, fhNextHour, today) || unsettledFor(memos, symbol, upNext.date, fhNextHour, today));
  }
  const projected = !!upNext && !pending && !duePending && !closed && isUnconfirmed({ date: upNext.date, session: upNext.hour || "", source: upNext.source }, today, nqAgrees);
  // 0015: name Nasdaq's day when it lists the next report elsewhere (the date itself stays the feed's).
  let nqNext: { date: string; session: Session } | undefined = skipContested ?? undefined;
  if (upNext && upNext === nextE && !duePending && !pending && !reported && !upNext.source && !closed) {
    const c = nqWin ? crossOne(symbol, upNext.date, (upNext.hour || "") as Session, nqWin) : null;
    if (c && !nqWin?.stale?.length) seen.push({ s: symbol, d: upNext.date, c, clear: windowCovered(nqWin, today) });
    // 0083: a cold window keeps the day contest an earlier read saw (from any colo).
    const use = c ?? (windowCovered(nqWin, today) ? null : memoCross(await memosOf(), symbol, upNext.date, today));
    if (use?.x === "differs" && use.xd) nqNext = { date: use.xd, session: use.xh ?? "" };
  }
  // 0099: the feed's timeless projection against Nasdaq's timed listing on another day: Nasdaq's day leads, unconfirmed.
  // Also once the feed's day has come or passed with no figures (0078's contest), until Nasdaq's own day passes.
  const leadNq = upNext && nqNext && !pending && !duePending && !checking && !closed && leadsNasdaq({ date: upNext.date, session: upNext.hour || "", source: upNext.source }, nqNext, today) ? nqNext : undefined;
  // 0104: the feed's timed session against Nasdaq's other session on the same day, with every recent report (at least
  // 3 measured) moving on Nasdaq's: Nasdaq's session leads (expected, the company hasn't said), the feed's is named.
  // A company date never gets here (`source`), and a Nasdaq listing on another day isn't this rule (0099/0078).
  // Only for a day still ahead: on the report day the 0039/0083 states follow the feed's session, so the time goes
  // back to "unconfirmed" there rather than headline a session that may already have passed.
  const leadable = !!upNext && upNext === nextE && !upNext.source && !pending && !duePending && !checking && !closed && !projected && !leadNq && upNext.date > today
    && (upNext.hour === "bmo" || upNext.hour === "amc") && (!nqNext || nqNext.date === upNext.date);
  // Review: only Nasdaq's live listing for that day counts as current evidence (never 0060's cached contest): a blank
  // session, or no listing, there drops the verdict, as the calendar's cross-check would.
  const nqLoaded = !!upNext && (!!nqNextDay || !!nqWin?.loaded.includes(upNext.date));
  // 0114: a timeless date inside the window whose Nasdaq day couldn't be read on this request: it is projected only for
  // want of a check, so it's said to be "being checked" (and re-read in 30 s), never "not yet confirmed" on an unfurl.
  const timeUnchecked = projected && upNext === nextE && !upNext.source && !upNext.hour && upNext.date > today && upNext.date <= windowEnd(today) && !nqLoaded && !nqNext;
  const liveContest = leadable && nqLoaded && isContested(upNext!.hour, nqOnNext);
  const leadNow = liveContest && nasdaqSessionLeads(upNext!.hour, nqOnNext, pastDates, closeOn, filedHabit) ? { h: nqOnNext as "bmo" | "amc", f: upNext!.hour as "bmo" | "amc" } : null;
  let sessionLead: { h: "bmo" | "amc"; f: "bmo" | "amc" } | null = leadNow;
  if (leadable) {
    const leads = await readLeads(env);
    const known = leadFor(leads, symbol, upNext!.date, upNext!.hour as string, today);
    // Recorded (or dropped) only on current evidence: Nasdaq's day loaded and, for a live contest, the price history.
    if (nqLoaded && (!liveContest || chart || filedHabit) && (leadNow || known)) rememberLead(env, ctx, leads, symbol, upNext!.date, leadNow, today);
    // Nasdaq's day couldn't be read, or the price history is down mid-contest: the shared verdict stands, as on the calendar.
    if (!leadNow && known && (!nqLoaded || (liveContest && !chart && nqOnNext === known.h))) sessionLead = { h: known.h, f: known.f };
    // 0180 review: an unsettled verdict recorded while the day was projected is dropped once Nasdaq's live listing no
    // longer contests it (the calendar can't check that day itself until it's inside the 14-day window).
    const u = leads?.[symbol];
    if (nqLoaded && !liveContest && u?.u && u.d === upNext!.date) rememberLead(env, ctx, leads, symbol, upNext!.date, null, today);
  }
  // 0180: a projected report (no company date) whose timed feed session Nasdaq's listing for that same day contradicts
  // (WFC, C, JPM "after the close" on Jan 14, Nasdaq and every bank-season report before the open). The feed's
  // placeholder is never the headline: Nasdaq's session leads under 0104's rule (every measured report moved on it),
  // else the time reads as contested (0062: unknown, both named). Only on current evidence (Nasdaq's day read now).
  // The calendar can't read Nasdaq that far ahead, so the verdict is shared through the same memo (`u` = unsettled).
  const projTimed = !!upNext && upNext === nextE && projected && !upNext.source && !pending && !duePending && !checking && !closed && !leadNq && !fhDown
    && upNext.date > today && (upNext.hour === "bmo" || upNext.hour === "amc") && nqLoaded;
  if (projTimed && isContested(upNext!.hour, nqOnNext) && (!nqNext || nqNext.date === upNext!.date)) {
    const f = upNext!.hour as "bmo" | "amc", n = nqOnNext as "bmo" | "amc";
    const leads = (!!chart || !!filedHabit) && nasdaqSessionLeads(f, n, pastDates, closeOn, filedHabit);
    if (leads) { sessionLead = { h: n, f }; nqNext = undefined; } else nqNext = { date: upNext!.date, session: n };
    // A price-history or report-history outage (fewer than 3 reports measurable) proves nothing either way: the shared
    // verdict is left as it was (review: an empty history must never write "unsettled" over a lead).
    const measurable = pastDates.slice(0, 4).filter((d) => !closedDayReport(d) && reactionMove(f, d, closeOn) != null && reactionMove(n, d, closeOn) != null).length >= 3;
    if (filedHabit === n || (chart && measurable)) rememberLead(env, ctx, await readLeads(env), symbol, upNext!.date, leads ? { h: n, f } : { h: n, f, u: 1 }, today);
  } else if (upNext && upNext === nextE && projected && !upNext.source && !pending && !duePending && !checking && !closed && !leadNq && !fhDown
    && upNext.date > today && (upNext.hour === "bmo" || upNext.hour === "amc") && !nqLoaded && !nqNext) {
    // Nasdaq's day can't be read on this request: the shared verdict stands, as it does on the calendar (0104's fallback).
    const m = (await readLeads(env))?.[symbol];
    if (m && m.d === upNext.date && m.f === upNext.hour) { if (m.u) nqNext = { date: upNext.date, session: m.h }; else sessionLead = { h: m.h, f: m.f }; }
  } else if (projTimed && !nqNext) {
    // Nasdaq agrees on that day (or doesn't list it): current evidence against a remembered verdict for that day.
    const leads = await readLeads(env);
    if (leads?.[symbol]?.d === upNext!.date) rememberLead(env, ctx, leads, symbol, upNext!.date, null, today);
  }
  // Only when there's something a memo could change: a contest, or current evidence against one.
  if (seen.some((x) => x.clear || x.c?.x === "differs" || x.c?.x === "agree")) rememberContests(env, ctx, await memosOf(), seen, today);
  // 0183: why Nasdaq's session leads: the company's own results 8-Ks settled it, else the stock's moves (0104).
  const leadFiled = !!sessionLead && filedHabit === sessionLead.h;
  const leadWhy = leadFiled ? "the company's own filings put its recent results out at that time too" : "the stock's moves after its recent reports all fit that time";
  // 0091: an upcoming report with no session (DELL's date-only notice, a blank feed time) says when the company has
  // usually reported, only when the stock's own moves settle it (3 of 4) and agree with the habit past moves use. Not
  // for a projection, a closed day, a Nasdaq disagreement or a contest: those already say why the time is open.
  // 0189 review: with Nasdaq down there are no report days to read the filings against, so a company-dated report
  // falls back to the settled file alone (as the calendar's `applyFiledHabit`), and the two surfaces agree.
  const usualFiled = filedHabit ?? (upNext?.source ? filedHabitBefore(SETTLED, symbol, upNext.date, today) : undefined);
  const usual = upNext && !upNext.hour && !pending && !duePending && !checking && !closed && !projected && !nqNext && !contest ? usualSession(habit, pastDates, closeOn, usualFiled) : null;
  // 0207: a feed row with no time at all (AAPL, PAYX, XOM) takes the usual time the company's filings settle, as the
  // calendar's `applyFiledHabit` does (same rule, same file), marked `hs: "h"`. Here, after every Nasdaq comparison and
  // the projection test, so the blank feed time still makes the date a projection and nothing reads it as the feed's.
  // Not against a contest or Nasdaq's other day, not on the report day, and not while Nasdaq's day is still to be read
  // (`unchecked`: its listing may give the time); the calendar leaves those rows alone too (`held`).
  if (upNext && upNext === nextE && !upNext.source && !upNext.hour && !pending && !duePending && !checking && !contest && !nqNext && !timeUnchecked && upNext.date > today && upNext.epsActual == null && upNext.revenueActual == null) {
    const h = filedHabitBefore(SETTLED, symbol, upNext.date, today) ?? recordHabit(today)(symbol, upNext.date);
    if (h) { upNext.hour = h; upNext.hs = "h"; }
  }
  // 0091: the company's call time, from its notice, under a company date (never turned into a session).
  const ovNext = upNext?.source ? activeOverrides(OVERRIDES, today)[symbol] : undefined;
  const call = ovNext && ovNext.date === upNext!.date ? ovNext.call : undefined;
  if (latest) read.push(reportedLine(name, { date: latest.date, session: latest.session, quarter: latest.quarter, epsE: latest.eE, epsA: latest.eA, reit, same: latest.same, ob: latest.ob }, today, (v) => epsIn(v, currency)));
  if (reported) read.push(reportedLine(name, { date: reported.date, session: settledOn(reported.date) ?? reported.hour, quarter: reported.quarter, epsE: reported.eE, epsA: reported.eA, nE: reportedUsd ? reported.nE : undefined, nA: reportedUsd ? reported.nA : undefined, reit, ...(outAc !== undefined ? { ac: outAc } : {}), ...(reportedUsd && reported.ob ? { ob: 1 as const } : {}), ...(reportedSame ? { same: "nasdaq" as const } : {}) }, today, (v) => epsIn(v, currency), (v) => epsIn(v, outAc ?? currency)));
  // 0162: a graded figure the release doesn't print as such (Costco's ex-items $4.93) is named with the one it does print
  // ($5.66), in the same line that quotes it, so a reader who sees $5.66 in the news knows both are true.
  const printedNow = ((): PrintedEps | undefined => {
    const r = reported ?? latest;
    const f = r && r.eA != null ? settledNearDay(symbol, r.date, today) : undefined; // ±1 day, as the history row matches
    return f && f.currency === currency && r!.eA === f.eps ? printedOf(f) : undefined;
  })();
  if (printedNow && read.length) read[read.length - 1] = `${read[read.length - 1]} That ${epsIn((reported ?? latest)!.eA, currency)} excludes ${printedNow.excludes}; ${name}'s release says ${epsIn(printedNow.printed, currency)} a share, including them.`;
  // 0149: the estimate a just-reported quarter was judged against was on another basis from the company's headline EPS.
  { const eb = ffo ? undefined : estimateBasis(EPS_BASIS, symbol); const jr = reported && tradingDaysSince(reported.date, today) <= JUST_DAYS ? reported : latest; if (eb && jr && !jr.ob && jr.eE != null && jr.eA != null) read.push(`The ${epsIn(jr.eE, currency)} estimate it was measured against is on ${eb.estimate === "gaap" ? "GAAP (official)" : "adjusted"} earnings a share. ${name} headlines ${eb.headline === "adjusted" ? "adjusted EPS" : "GAAP EPS"}, a different figure, so its headline number and this estimate aren't like for like.`); }
  // 0139: a figure settled from the release says where it came from.
  // Review: only for the adjusted figure, and only when it was judged (a basis or pending line must not be contradicted).
  if (reported && filed && !printedNow && filed.basis === "adjusted" && reported.eA === filed.eps && epsJudged(epsVerdict({ eA: reported.eA, eE: reported.eE, reit })))
    read.push(`That ${epsIn(filed.eps, currency)} is the adjusted figure from the company's own release, the measure the estimate is set on.`);
  if (checking) {
    read.push(`${name}'s Q${checking.quarter} report: our data feed dated it ${longDay(checking.date)}${checking.hour ? ` ${WHEN_LONG[checking.hour as Session] ?? ""}` : ""}, and no results are in our data yet. We're still comparing that date with Nasdaq's calendar, so it may not have been the report day.`);
  } else if (duePending) {
    read.push(pendingLine(name, { date: duePending.date, session: duePending.hour, quarter: duePending.quarter }, today));
    if (duePending.eE != null && !ffo) read.push(`The estimate going in was ${epsIn(duePending.eE, currency)} a share.`);
  } else if (pending) {
    read.push(`${name}'s Q${pending.quarter} report date is not confirmed yet: the data feed expected it on ${longDay(pending.passed)} and has no results yet.`);
  } else if (upNext && closed) {
    read.push(`${name}'s Q${upNext.quarter} report date is not confirmed yet: the data feed projects ${longDay(upNext.date)}, when the market is closed (${closed}).`);
  } else if (upNext && projected && (!nqNext || (nqNext.date === upNext.date && !!nqNext.session && !!upNext.hour && nqNext.session !== upNext.hour))) {
    // 0007: the feed's projection, not the company's date: "expected around", and no session stated as fact.
    // 0180: a same-day time contest on a projected date is named here, and the date still reads as a projection.
    const time = sessionLead ? ` Nasdaq's calendar lists it ${WHEN_LONG[sessionLead.h]}, and ${leadWhy}; our data feed says ${WHEN_LONG[sessionLead.f]}.`
      : nqNext?.session && upNext.hour && nqNext.session !== upNext.hour ? ` The time isn't confirmed either: our data feed says ${WHEN_LONG[upNext.hour as Session]}, Nasdaq's calendar ${WHEN_LONG[nqNext.session]}.` : "";
    read.push(`${name}${reported || latest ? "'s next report" : `'s Q${upNext.quarter} report`} is expected around ${longDay(upNext.date)}, but we haven't found the company's announcement of the date yet.${time}`);
  } else if (upNext && leadNq) {
    read.push(`Nasdaq's calendar lists ${name}${reported || latest ? "'s next report" : `'s Q${upNext.quarter} report`} on ${longDay(leadNq.date)} ${WHEN_LONG[leadNq.session]}, but that's unconfirmed: our data feed projects ${longDay(upNext.date)}, and we haven't found a company announcement of the date.`);
  } else if (upNext && nqNext && nqNext.date !== upNext.date && upNext.date <= today) {
    // 0078: the feed's day has come, Nasdaq lists another, the company hasn't said: no "reports today", no "expected".
    read.push(`${name}'s Q${upNext.quarter} report date isn't confirmed: our data feed put it on ${longDay(upNext.date)}, but Nasdaq's calendar lists ${longDay(nqNext.date)}${nqNext.session ? ` ${WHEN_LONG[nqNext.session]}` : ""}, and no results are in our data yet.`);
  } else if (upNext && sessionLead) {
    // 0104: Nasdaq's session leads; the feed's is named as the disagreement, and nothing reads as the company's word.
    read.push(`${name}${reported || latest ? "'s next report is" : " reports"} Q${upNext.quarter} on ${longDay(upNext.date)} ${WHEN_LONG[sessionLead.h]} (expected; we haven't found a company announcement yet): that's when Nasdaq's calendar lists it, and ${leadWhy}. Our data feed says ${WHEN_LONG[sessionLead.f]}.`);
  } else if (upNext) {
    const when = upNext.hour ? `${WHEN_LONG[upNext.hour as Session] ?? ""}${upNext.hs === "n" && !nqNext ? " (expected; we haven't found a company announcement yet)" : ""}` : nqNext ? "" : usual ? `(time not announced; going by its last reports, it usually reports ${WHEN_LONG[usual]})` : timeUnchecked ? "(the time is still being checked against Nasdaq's calendar)" : "(time not yet confirmed)";
    // 0059: a date Nasdaq lists elsewhere is said to be unconfirmed, as on the calendar.
    const nqWhen = nqNext ? (nqNext.date === upNext.date ? (nqNext.session ? `it ${WHEN_LONG[nqNext.session]} that day` : "it at another time that day") : `${longDay(nqNext.date)}${nqNext.session ? ` ${WHEN_LONG[nqNext.session]}` : ""}`) : "";
    // 0062: same day, other session: lead with the day and call the time unconfirmed, as the sheet's headline does.
    if (nqNext && nqNext.date === upNext.date && nqNext.session && upNext.hour && nqNext.session !== upNext.hour)
      read.push(`${name}${reported || latest ? "'s next report is" : " reports"} Q${upNext.quarter} on ${longDay(upNext.date)}, time unconfirmed: our data feed says ${WHEN_LONG[upNext.hour as Session]}, Nasdaq's calendar ${WHEN_LONG[nqNext.session]}.`);
    else read.push(`${name}${reported || latest ? "'s next report is" : " reports"} Q${upNext.quarter} on ${longDay(upNext.date)} ${when}${nqNext ? `, but that's unconfirmed: Nasdaq's calendar lists ${nqWhen}` : ""}.`.replace(" .", ".").replace(" ,", ","));
  }
  // 0141: no next report anywhere (no feed row, no company date): said plainly, never left for the reader to infer.
  // Review: not when the feed never answered (`fhDown`: it may list one), nor beside a company date we hold for a report
  // whose figures aren't in yet (that notice *is* the company's announcement; the sheet says nothing new about it).
  if (undated?.late && undated.early) read.push(`${name}'s Q${undated.quarter} report date is not confirmed yet: it reported the same quarter last year on ${longDay(undated.lastYear!)}, that time has passed, and no results are in our data yet.`);
  else if (undated?.late) read.push(`${name}'s Q${undated.quarter} report date is not confirmed yet: our data feed has no date for it${undated.lastYear ? ` (it reported the same quarter last year on ${longDay(undated.lastYear)})` : ""}, and no results are in our data yet.`);
  else if (undated?.early) read.push(`${name}'s Q${undated.quarter} report date hasn't been found yet: it reported the same quarter last year on ${longDay(undated.lastYear!)}, so it's usually out ${undated.around}. Our data feed projects a day weeks before that, and we haven't found a company announcement of the date, so we don't show that day as the report date.`);
  else if (undated) read.push(`${name}'s Q${undated.quarter} report date hasn't been found yet${undated.lastYear ? `: it reported the same quarter last year on ${longDay(undated.lastYear)}, so it's usually out ${undated.around}` : ""}. ${feedless && !skip ? "Our data feed has no date for it yet, and we haven't found the company's announcement." : "Our data feed skips to the quarter after it, so we don't show that date as the next report."}`);
  const fiscal = fyDropped && !upNext && !undated && !pending && !duePending && !checking ? { note: fiscalNote(name, fyChange, fyShift?.newest), ...(fyChange ? { source: fyChange.source } : {}) } : null;
  if (fiscal) read.push(fiscal.note);
  else if (!upNext && !undated && !pending && !duePending && !checking && !fhDown && (latest || !(activeOverrides(OVERRIDES, today)[symbol]?.date > (history.find((h) => h.date.length === 10)?.date ?? ""))) && history.some((h) => h.date.length === 10))
    read.push(`${name}'s next report date isn't known yet: our data feed doesn't list one, and we haven't found the company's announcement.`);
  const estLine = duePending || checking ? null
    : ffo ? ((pending ? pending.eE : estNext?.epsEstimate) != null ? `${name} is a REIT whose recent results came in on a different measure from the feed's estimate (usually funds from operations against net income a share), so we don't quote the estimate as the bar.` : null)
    // 0058: last quarter's actual on the upcoming estimate's basis (Finnhub's), never Nasdaq's ($2.95 vs $1.84 for AMD).
    // 0136: and the history row's own actual for that quarter, so a split between the two is named, never left unexplained.
    // 0157: last quarter is the report just out, whose figure isn't in yet: no comparison with an older one.
    : unlisted ? readEstimate(name, estNext?.epsEstimate, currency, null)
      ?? (estNext?.epsEstimate != null && Number.isFinite(estNext.epsEstimate) ? `Wall Street expects ${epsIn(estNext.epsEstimate, currency)} a share for the next report.` : null)
    // 0195: last quarter has no figure the company printed (Bitmine's 10-K-only fourth quarter): the bar, then why there's nothing to set it beside.
    : history[0]?.unprinted && history[0].epsA == null && !pending ? (() => { const l = readEstimateOffBasis(name, estNext?.epsEstimate, null); return l ? `${l} ${history[0].unprinted} The quarters before it are the company's own reported figures, which may not be on the same basis as that estimate (one-off items can be in one and not the other), so we don't compare them.` : null; })()
    : history[0] && offBasisLast.has(history[0]) && !pending ? readEstimateOffBasis(name, estNext?.epsEstimate, history[0].epsA)
    // 0191: Nasdaq's consensus (the feed has none) beside Nasdaq's own figure for last quarter (the history row), the
    // same source's basis; with no such figure, the bar alone, said as Nasdaq's.
    : nqEst != null && !pending ? (history[0] && !history[0].cur && history[0].epsA != null && !history[0].unprinted ? readEstimate(name, nqEst, currency, history[0].epsA)?.replace(/^Wall Street expects/, "Nasdaq's consensus is") ?? null : null)
      ?? `Nasdaq's consensus is ${epsIn(nqEst, currency)} a share for the next report; our data feed has no estimate for it.`
    // 0243: a dated seed is said as what it is: a consensus recorded on that day, never a live read.
    : seedAt && seedE != null && !pending && upNext === nextE && estNext === nextE ? `A consensus we recorded on ${seedDay(seedAt)} had ${epsIn(seedE, currency)} a share for the next report. It isn't a live read: our data feed has no estimate for it, and Nasdaq's calendar ${nqUnread ? "isn't answering" : "doesn't list it yet"}.`
    : readEstimate(name, pending ? pending.eE : estNext?.epsEstimate, currency, history[0] ? fhActual.get(history[0]) ?? (reportCur ? history[0].epsA : null) : null, history[0] && !history[0].cur ? history[0].epsA : null, history[0] ? nqSplitActual.get(history[0]) : null);
  // 0149: an estimate on another basis from the company's headline EPS (Chewy: GAAP vs adjusted) says so, every time.
  const estBasisOf = !ffo && !duePending && !checking ? estimateBasis(EPS_BASIS, symbol) : undefined;
  const estOfBasis = pending ? pending.eE : estNext?.epsEstimate;
  if (estBasisOf && estOfBasis != null && Number.isFinite(estOfBasis)) read.push(readBasis(name, estLine, epsIn(estOfBasis, currency), estBasisOf));
  else if (estLine) read.push(estLine);
  if (beatRate) read.push(recordLine(beatRate));
  // 0060: say how past moves were measured when the two calendars disagree on the time.
  if (contested && chart && history.length) read.push(habit
    ? `The two calendars disagree on the time, so past moves are measured on the day ${filedHabit === habit ? "the company's own filings say its recent results came out" : "the stock has usually moved"}: ${habit === "bmo" ? "the report day, as for a report before the open" : "the day after, as for a report after the close"}.`
    : "The two calendars disagree on the time, and the stock's past moves don't settle it, so we can't tell which day the market reacted.");
  if (expectedMove != null) read.push(`The stock has moved about ±${expectedMove.toFixed(1)}% on a typical report${out ? "." : " — that's the size of swing to be ready for."}`);
  // 0044: an overdue quarter (pending) may already have reported, so it isn't "going into the report".
  const trendRead = setup.grade && !out ? trendLine(setup.trend, !!upNext && !pending) : null;
  if (trendRead) { read.push(trendRead); const r = rsiLine(setup.rsi); if (r) read.push(r); }
  if (compass.grade) read.push(`As a long-term holding it grades ${compass.grade} on Compass quality.`);


  const body: TickerResponse = {
    symbol,
    profile: profile?.name ? { name: profile.name, logo: profile.logo, industry: profile.finnhubIndustry, country: profile.country, web: profile.weburl, ...profileCap(U[symbol], profile, chart), exchange: profile.exchange, ipo: profile.ipo } : null,
    quote: quote?.c ? { price: quote.c, change: quote.d, changePct: quote.dp, prevClose: quote.pc, asOf: quote.t } : null,
    next: checking ? { date: checking.date, session: checking.hour as Session, quarter: checking.quarter, year: checking.year, epsE: checking.eE, revE: checking.rE, currency, status: "checking" }
      : duePending ? { date: duePending.date, session: duePending.hour as Session, quarter: duePending.quarter, year: duePending.year, epsE: duePending.eE, revE: duePending.rE, currency, status: "results-pending", ...(nqEst != null && duePending.eE === nqEst ? { estFrom: "nasdaq" as const } : {}), ...(nqUnread && (duePending.eE == null || seedAt) ? { estMissing: "unreached" as const } : {}), ...(seedAt && duePending.eE != null && duePending.eE === seedE ? { estFrom: "seed" as const, estAsOf: seedAt } : {}) }
      : pending ? { date: pending.passed, session: pending.hour, quarter: pending.quarter, year: pending.year, epsE: pending.eE, revE: pending.rE, currency, overdue: true }
      : undated?.late ? { date: "", session: "", quarter: undated.quarter, year: undated.year, epsE: null, revE: null, currency, overdue: true }
      : undated ? { date: "", session: "", quarter: undated.quarter, year: undated.year, epsE: undated.early ? estNext?.epsEstimate ?? null : null, revE: undated.early ? estNext?.revenueEstimate ?? null : null, currency, undated: true, ...(undated.lastYear ? { lastYear: undated.lastYear, around: undated.around } : {}), ...(undated.early ? { early: 1 as const } : {}), ...(feedless && !skip ? { feedless: 1 as const } : {}) }
      : upNext && leadNq ? { date: leadNq.date, session: leadNq.session, quarter: upNext.quarter, year: upNext.year, epsE: upNext.epsEstimate, revE: upNext.revenueEstimate, currency, hs: "n", feedDay: upNext.date }
      : upNext && sessionLead ? { date: upNext.date, session: sessionLead.h, quarter: upNext.quarter, year: upNext.year, epsE: upNext.epsEstimate, revE: upNext.revenueEstimate, currency, hs: "n", feedSession: sessionLead.f, ...(leadFiled ? { leadFiled: 1 as const } : {}), ...(projected ? { projected: true as const } : {}) }
      : upNext ? { date: upNext.date, session: (upNext.hour || "") as Session, quarter: upNext.quarter, year: upNext.year, epsE: upNext.epsEstimate, revE: upNext.revenueEstimate, currency, ...(upNext.source ? { confirmed: upNext.source } : {}), ...(nqEst != null && upNext === nextE && upNext.epsEstimate === nqEst ? { estFrom: "nasdaq" as const } : {}), ...(nqUnread && upNext === nextE && (upNext.epsEstimate == null || seedAt) ? { estMissing: "unreached" as const } : {}), ...(seedAt && upNext === nextE && (upNext.epsEstimate != null || upNext.revenueEstimate != null) ? { estFrom: "seed" as const, estAsOf: seedAt } : {}), ...((upNext.hs === "n" || (upNext.hs === "h" && !upNext.source)) && upNext.hour ? { hs: upNext.hs as "n" | "h" } : {}), ...(closed ? { closed } : {}), ...(nqNext ? { nasdaq: nqNext } : {}), ...(projected ? { projected: true as const } : {}), ...(timeUnchecked ? { unchecked: true as const } : {}), ...(usual ? { usual } : {}), ...(call ? { call } : {}) } : null,
    ...(latest ? { justReported: { date: latest.date, session: latest.session, quarter: latest.quarter, year: latest.year, epsE: latest.eE, epsA: latest.eA, currency, ...(reit ? { reit: true as const } : {}), ...(latest.same ? { same: latest.same } : {}), ...(latest.ob ? { ob: latest.ob } : {}), ...(printedNow ? { printed: printedNow.printed, excludes: printedNow.excludes } : {}) } } : {}),
    ...(reported && tradingDaysSince(reported.date, today) <= JUST_DAYS ? { justReported: { date: reported.date, session: (settledOn(reported.date) ?? reported.hour) as Session, quarter: reported.quarter, year: reported.year, epsE: reported.eE, epsA: reported.eA, currency, ...(outAc !== undefined ? { ac: outAc } : {}), ...(reportedUsd && reported.nE != null ? { nE: reported.nE } : {}), ...(reportedUsd && reported.nA !== undefined ? { nA: reported.nA } : {}), ...(reportedUsd && reported.ob ? { ob: 1 as const } : {}), ...(reportedSame ? { same: "nasdaq" as const } : {}), ...(reit ? { reit: true as const } : {}), ...(printedNow && reported.eA != null ? { printed: printedNow.printed, excludes: printedNow.excludes } : {}) } } : {}),
    compass, setup, history, expectedMove, beatRate, street,
    ...(contest && chart ? { moveSession: { feed: contest.feed, nasdaq: contest.nasdaq, session: habit, ...(filedHabit && filedHabit === habit ? { filed: 1 as const } : {}) } } : {}),
    spark: chart ? chart.c.slice(-126) : [],
    chart: chart ? shapeChart(chart.t, chart.c) : null,
    quarters: quartersFrom(withoutOff(quarterly, brk.off), profile?.shareOutstanding ?? null),
    read, warnings,
    ...(fiscal ? { fiscal } : {}),
  };
  if (ffo && body.next) body.next.epsBasis = "ffo";
  { const eb = ffo ? undefined : estimateBasis(EPS_BASIS, symbol); if (eb && body.next && body.next.epsE != null) body.next.estBasis = { est: eb.estimate, headline: eb.headline }; if (eb && body.justReported && body.justReported.epsE != null && !body.justReported.ac) body.justReported.estBasis = { est: eb.estimate, headline: eb.headline }; }
  if (reportCur && body.next) body.next.reportCurrency = reportCur; // 0140
  // 0136: last quarter's actual on the estimate's basis, when the history row names another, so the AI preview sees both.
  if (body.next && !ffo && !body.next.estFrom && isUsd(currency) && history[0] && !history[0].cur) { const fa = fhActual.get(history[0]) ?? null; if (actualsSplit(fa, history[0].epsA)) body.next.lastA = fa!; }
  // 0053: the months each quarter covers, so the sheet never names it by the feed's fiscal year.
  if (body.next && undated?.early && sameQ && !body.next.date) body.next.periodEnd = nextPeriod(sameQ); // exact: the same quarter a year on
  else if (body.next) { const pe = endOf(body.next.feedDay ?? (body.next.date || (undated?.expected ?? "")), body.next); if (pe) body.next.periodEnd = pe; }
  if (body.justReported) { const pe = endOf(body.justReported.date, body.justReported); if (pe) body.justReported.periodEnd = pe; }
  if (calReadAt != null) READ_AT.set(body, calReadAt);
  return body;
}
/** 0128 bounce 1: when a built sheet's `symbol=` reading was fetched (not part of the response). */
const READ_AT = new WeakMap<TickerResponse, number>();

/** 0100: the calendar's cached row for `symbol`'s report on `day`, or a day either side (the feed's day can be one off
 *  Nasdaq's). Cache only, read in order and stopping at the first row with figures: only non-dollar sheets ask. The
 *  last good copy only for the day itself, so a cold sheet costs at most 4 cache reads (the 50-per-request cap). */
type CalRowNear = { d: string; eE: number | null; eA: number | null; ec?: string; o?: string; h?: string; q?: number; y?: number; rE?: number | null; rA?: number | null };
/** 0139 bounce 2: a settled report as the calendar's row for it (the release's EPS against the settled consensus). */
function settledNear(f: SettledFigure, symbol: string): CalRowNear {
  const r = settledRow({ d: f.date, q: f.quarter, y: f.year } as Partial<EarningsEvent>, f, estCur(symbol));
  return { d: f.date, eE: r.eE ?? null, eA: r.eA ?? null, ...(r.ec ? { ec: r.ec } : {}), h: settledHour(SETTLED, symbol, f.date, f.date) ?? "", q: f.quarter, y: f.year, rE: null, rA: null };
}
/** 0139 bounce 2: the settled report within a day of `day` (the feed's day can be one off Nasdaq's), once it's out. */
const settledNearDay = (symbol: string, day: string, today: string) =>
  FIGURES[symbol]?.find((f) => f.date <= today && Math.abs(daysApart(f.date, day)) <= 1);
/**
 * 0172: the estimate the calendar row shows for a non-dollar report whose figures are pending: the committed bar
 * (`data/est-snapshots.json`) first, as the calendar lays it over every colo (0164), else this colo's cached row for the
 * day (or a day either side), which already carries its pre-report snapshot. Null for a row in another currency (an ADR's
 * dollar pair, Nasdaq's `pr: "n"`), or when no row is cached: then the calendar has no bar to show either.
 */
async function nonUsdPendingBar(symbol: string, day: string, currency: string): Promise<number | null> {
  const committed = committedBar(EST_BUNDLE, symbol, day)?.eE;
  if (typeof committed === "number") return committed;
  for (const d of [day, addDays(day, -1), addDays(day, 1)]) {
    try {
      const r = (await cachedDayRows(d, d === day))?.find((x) => x.s === symbol && !x.ns);
      if (!r) continue;
      return r.pr === "n" || (r.ec && r.ec !== currency) || typeof r.eE !== "number" ? null : r.eE;
    } catch { /* an unreadable day says nothing */ }
  }
  return null;
}

async function calendarRowNear(symbol: string, day: string): Promise<CalRowNear | null> {
  // 0139: a report day the company's release settled gives its figure, as /api/calendar does.
  // Bounce 2: whatever pair the cached row holds (Nasdaq's dollars too), in the release's currency against its consensus.
  const filedEps = (d: string, _r?: EarningsEvent) => settledEps(FIGURES, symbol, d, d)?.eps;
  // 0139 reopened: and a non-dollar feed figure it hasn't settled is no figure (the beat record never counts it).
  const unvouched = (d: string, r: EarningsEvent) => filedEps(d, r) === undefined && unvouchedFeedFigures(symbol, r.ec ?? estCur(symbol), { ...r, d }, d);
  const near = (d: string, r: EarningsEvent): CalRowNear => { const f = settledEps(FIGURES, symbol, d, d); return f ? settledNear(f, symbol) : near0(d, r); };
  const near0 = (d: string, r: EarningsEvent): CalRowNear => unvouched(d, r) ? { d, eE: r.eE ?? null, eA: null, ...(r.ec ? { ec: r.ec } : {}), ...(r.o ? { o: r.o } : {}), h: settledHour(SETTLED, symbol, d, d) ?? r.h ?? "", q: r.q, y: r.y, rE: r.rE ?? null, rA: null } : ({ d, eE: r.eE ?? null, eA: filedEps(d, r) ?? r.eA ?? null, ...(r.ec ? { ec: r.ec } : {}), ...(r.o ? { o: r.o } : {}), h: settledHour(SETTLED, symbol, d, d) ?? r.h ?? "", q: r.q, y: r.y, rE: r.rE ?? null, rA: r.rA ?? null });
  // 0103: the report the calendar confirmed on Nasdaq's day comes first: a twin cached next door (another basis, a
  // day off) must never stand in for it on the sheet (review of #188).
  if (symbol in ADS_SHARES) {
    const memo = await readAdsMemo();
    for (const d of [day, addDays(day, -1), addDays(day, 1)]) {
      const r = memo[adsMemoKey(symbol, d)]?.row;
      if (r && r.eA != null) return near(d, r);
    }
  }
  for (const d of [day, addDays(day, -1), addDays(day, 1)]) {
    try {
      const rows = await cachedDayRows(d, d === day);
      const e = rows ? rows.find((x) => x.s === symbol && !x.ns && (x.eA != null || filedEps(d, x) != null)) : undefined;
      if (e) return near(d, e);
    } catch { /* an unreadable day says nothing */ }
  }
  return null;
}

/** 0157: past days with a report this young still lead the sheet as "just reported" (JUST_DAYS trading days). */
const recentDays = (today: string, notBefore: string) => lookbackDays(today, notBefore).filter((d) => tradingDaysSince(d, today) <= JUST_DAYS);
/** 0157: a quarterly reporter's next feed date this far past Nasdaq's newest report leaves a quarter between them. */
const QUARTER_GAP_DAYS = 115;
/** 0157: a report the calendar shows from the last JUST_DAYS trading days that Nasdaq's history doesn't list yet (it lags a
 *  day to three in peak season), as the report-day row (0039) would read: figures from the calendar's cached day, the
 *  company's session. `said`: the company dated that day (date-overrides.json), so it is reported even with no figures
 *  in yet. Without a company date, only a row with figures, for the quarter just before the feed's next, counts (a passed
 *  feed projection with no figures is 0038's overdue path, never a report). Cache only: at most a handful of reads,
 *  and only when Nasdaq's newest report is a quarter old. */
async function recentCalendarReport(symbol: string, a: { today: string; lastE: any; nextE: any; newestNq: string | null; prevNq: string | null; fhNewest: { quarter?: unknown; year?: unknown } | null; currency: string; nqHist: NqReport[] | null; ctx: ExecutionContext; feedQuarters?: unknown }): Promise<{ row: DayRow; said: boolean } | null> {
  const { today, lastE, nextE, newestNq } = a;
  // Not the report Nasdaq already lists (0141/0144's `latest` takes that one): a next report comes a quarter later.
  const unlisted = (d: string) => !newestNq || daysApart(newestNq, d) >= 30;
  if (lastE?.source && lastE.date < today && tradingDaysSince(lastE.date, today) <= JUST_DAYS && unlisted(lastE.date)) {
    // The calendar's own row for the company's day (or a day either side: the feed's day can be one off), as /api/calendar
    // serves it: settled figures first, an unvouched non-dollar figure withheld (0139).
    const r = await calendarRowNear(symbol, lastE.date);
    let fig: { eE: number | null; eA: number | null; rE?: number | null; rA?: number | null; pr?: "s" | "n"; ob?: 1 } | null = r && r.d < today && Math.abs(daysApart(r.d, lastE.date)) <= 1 && !(r.ec && r.ec !== a.currency) ? r : null;
    // Live check of 0157: a company-dated row's figures aren't in the day's cache at all. /api/calendar fills them as it
    // serves (0097's `preReportMoved`, Nasdaq's per-date copy of that day or the weekday before), so the sheet runs the
    // same step, cache only (at most two reads), and quotes the pair the calendar row shows (THOR $0.03 vs $0.17).
    if (!fig) {
      const ev = { s: symbol, d: lastE.date, h: lastE.hour || "", q: lastE.quarter, y: lastE.year, eE: lastE.epsEstimate ?? null, eA: null, rE: lastE.revenueEstimate ?? null, rA: null, o: lastE.source, t: 0, ...(lastE.feedDate ? { sd: lastE.feedDate } : {}) } as unknown as EarningsEvent;
      const m = (await preReportMoved([ev], today, a.ctx, false))[0];
      if (m && m.eA != null && !(m.ec && m.ec !== a.currency)) fig = { eE: m.eE ?? null, eA: m.eA, rE: m.rE ?? null, rA: m.rA ?? null, ...(m.pr ? { pr: m.pr } : {}), ...(m.ob ? { ob: m.ob } : {}) };
      // 0201: still bare a trading day on, the calendar's own fallback (the feed's actual for the quarter, `fa`), so the
      // sheet quotes what the calendar row shows instead of "Figures not in yet".
      // Same gate as the calendar (`feedDollars`), so the two surfaces always agree; the sheet's list is already on the
      // row's share basis (`shareEps`).
      else if (a.currency === "USD" && wantsFeedActual(ev, today, feedDollars)) {
        const f = withFeedActual(ev, feedQuarterFor(ev, a.feedQuarters));
        if (f.eA != null) fig = { eE: f.eE ?? null, eA: f.eA, rE: ev.rE ?? null, rA: null };
      }
    }
    return {
      said: true,
      // No cached day: the feed row the company's date moved (its figures fit that date, 0081), else none.
      row: { date: lastE.date, hour: (lastE.hour || "") as string, quarter: lastE.quarter, year: lastE.year, eE: fig ? fig.eE : lastE.epsEstimate ?? null, eA: fig ? fig.eA : lastE.epsActual ?? null, rE: fig ? fig.rE ?? null : lastE.revenueEstimate ?? null, rA: fig ? fig.rA ?? null : lastE.revenueActual ?? null, ...(fig?.pr ? { pr: fig.pr } : {}), ...(fig?.ob ? { ob: 1 as const } : {}) },
    };
  }
  // 0157 bounce 1: COST without a company date. The feed's own newest past row has figures, is JUST_DAYS young and is a
  // quarter after Nasdaq's newest: that is the report just out (its history row already reads it). 0080's phantom drop only
  // runs from the third trading day, so in this window the row is what the calendar itself shows for that day. The
  // calendar's cached row for that day wins when it has figures (its pre-report bar, 0087), as /api/calendar serves it.
  // Review: not an ADR (its cached pair can be per ordinary share, 0103, as the THOR path below), and only when the feed's
  // next is a later quarter (a "next" for the same quarter means the feed itself hasn't settled which day it was).
  const later = !nextE || nextE.year > lastE?.year || (nextE.year === lastE?.year && nextE.quarter > lastE?.quarter);
  if (lastE && !lastE.source && !(symbol in ADS_SHARES) && later && lastE.date < today && tradingDaysSince(lastE.date, today) <= JUST_DAYS && unlisted(lastE.date) && lastE.epsActual != null) {
    const r = await calendarRowNear(symbol, lastE.date);
    const fig = r && r.d === lastE.date && r.eA != null && !(r.ec && r.ec !== a.currency) && !r.o ? r : null;
    return {
      said: false,
      row: { date: lastE.date, hour: (lastE.hour || "") as string, quarter: lastE.quarter, year: lastE.year, eE: fig ? fig.eE ?? null : lastE.epsEstimate ?? null, eA: fig ? fig.eA : lastE.epsActual, rE: fig ? fig.rE ?? null : lastE.revenueEstimate ?? null, rA: fig ? fig.rA ?? null : lastE.revenueActual ?? null },
    };
  }
  // THOR without its notice: the feed projects Q2 on Mar 1, 160 days after Nasdaq's Sep 22, so Q1 is in between.
  // Review: only a quarterly reporter (two Nasdaq reports a quarter apart), and only when the feed's own quarter labels
  // leave one out (its newest reported quarter is two before the next), so a December-year company's Q3 → Q4 gap and a
  // twice-a-year filer cost no cache reads. ADRs keep 0103's per-ADS path (their cached pair can be another basis).
  if (!newestNq || !a.prevNq || !nextE || nextE.source || symbol in ADS_SHARES || daysApart(newestNq, nextE.date) <= QUARTER_GAP_DAYS) return null;
  if (daysApart(a.prevNq, newestNq) > QUARTER_GAP_DAYS || daysApart(a.prevNq, newestNq) < 30) return null;
  const q = nextE.quarter > 1 ? { quarter: nextE.quarter - 1, year: nextE.year } : { quarter: 4, year: nextE.year - 1 };
  const before = q.quarter > 1 ? { quarter: q.quarter - 1, year: q.year } : { quarter: 4, year: q.year - 1 };
  if (a.fhNewest?.quarter !== before.quarter || a.fhNewest?.year !== before.year) return null;
  const days = recentDays(today, addDays(newestNq, 30));
  if (!days.length) return null;
  let row = await passedRow(symbol, q, days);
  if (!row || row.o) return null; // a company-dated row comes through `lastE` above
  // 0080: figures on a day Nasdaq's own calendar says it never reported on aren't a report.
  if ((row.eA != null || row.rA != null) && phantomReport(row.d, a.nqHist, today, row.o) && (row.nx || (await nasdaqDayOmits(symbol, row.d, today, a.ctx)))) row = settleFiguresRow(row, a.nqHist, today);
  if (row.eA == null || (row.ec && row.ec !== a.currency)) return null;
  return { said: false, row: { date: row.d, hour: row.h ?? "", quarter: q.quarter, year: q.year, eE: row.eE ?? null, eA: row.eA, rE: row.rE ?? null, rA: row.rA ?? null, ...(row.nE != null ? { nE: row.nE } : {}), ...(row.nA !== undefined ? { nA: row.nA } : {}), ...(row.pr ? { pr: row.pr } : {}) } };
}

/** 0100: units of `cur` per US dollar on `day` (Yahoo's `CNY=X` close on or before it), else the universe's refreshed
 *  rate, else null (then nothing is shown to agree). */
async function fxPerUsd(cur: string, day: string, symbol: string, ctx: ExecutionContext): Promise<number | null> {
  if (/^[A-Z]{3}$/.test(cur)) {
    try {
      const fx = await candles(`${cur}=X`, "1y", ctx);
      const rate = rateOn(fx.t, fx.c, day);
      if (rate != null) return rate;
    } catch { /* fall through */ }
  }
  const usdPer = (U[symbol] as { fx?: number; mcCur?: string } | undefined);
  return usdPer?.fx && usdPer.fx > 0 && usdPer.mcCur === cur ? 1 / usdPer.fx : null;
}

/** The newest cached calendar row for `symbol` on `days` (newest first), whatever its quarter. */
async function newestRow(symbol: string, days: string[]): Promise<EarningsEvent | null> {
  const found = await Promise.all(days.map(async (d) => {
    try {
      const rows = await cachedDayRows(d);
      return rows ? rows.find((x) => x.s === symbol && !x.ns) ?? null : null;
    } catch { return null; } // an unreadable day says nothing
  }));
  return found.find((e) => e != null) ?? null;
}

/** 0092: how many weekdays ahead (today first) the calendar's cached days are read for a sheet whose `symbol=` failed,
 *  and for how many of them a cold day falls back to the last good copy (the nearest days, where peak week is). */
const CAL_NEXT_DAYS = 10;
const CAL_NEXT_STALE_DAYS = 5;
/**
 * 0092: the next report as the calendar's cached days list it (fresh, else the last good copy for the nearest days), in
 * `symbol=`'s shape. Cache only, read in order and stopping at the first upcoming row: a reporter this week costs a few
 * reads, a company nothing lists at most CAL_NEXT_DAYS + CAL_NEXT_STALE_DAYS. The sheet was already near the 0085
 * per-request cache-read budget, so don't widen this. A row with today's figures is kept and the scan goes on for the
 * report after it.
 */
async function calendarNext(symbol: string, today: string): Promise<any[]> {
  const days: string[] = [];
  for (let i = 0; days.length < CAL_NEXT_DAYS; i++) {
    const d = addDays(today, i);
    const wd = new Date(d + "T12:00:00Z").getUTCDay();
    if (wd !== 0 && wd !== 6) days.push(d);
  }
  const out: any[] = [];
  for (const [i, d] of days.entries()) {
    try {
      const hit = (await caches.default.match(CAL_DAY(d))) ?? (i < CAL_NEXT_STALE_DAYS ? await caches.default.match(CAL(`cal:stale:v3:${d}`)) : undefined);
      const e = hit ? ((await hit.json()) as EarningsEvent[]).find((x) => x.s === symbol && x.d >= today) : undefined;
      if (!e) continue;
      out.push({ symbol, date: e.d, hour: e.h ?? "", quarter: e.q, year: e.y, epsEstimate: e.eE ?? null, epsActual: e.eA ?? null, revenueEstimate: e.rE ?? null, revenueActual: e.rA ?? null });
      if (e.eA == null && e.rA == null) break;
    } catch { /* an unreadable day says nothing */ }
  }
  return out;
}

/** 0086: a report the feed projects (no company date, not on a closed day) with a timed session the last report could contradict. */
function projectedTimed(row: any, today: string): boolean {
  return !!row && !row.source && (row.hour === "bmo" || row.hour === "amc") && !closedDay(row.date) && isProjected({ date: row.date, session: row.hour, source: row.source }, today);
}

/**
 * 0090: the company dated its latest report without a session (HP, ROAD: a call time isn't a session). The calendar's
 * cached day rows are the raw feed's, so their session for that report is the feed's guess, never evidence for the
 * day past moves are measured on.
 */
/** 0189: the call time on each company's active date notice, for `applyFiledHabit`. */
const overrideCall = (today: string) => (s: string): string | undefined => activeOverrides(OVERRIDES, today)[s]?.call;

function sessionlessDated(symbol: string, today: string): boolean {
  const o = activeOverrides(OVERRIDES, today)[symbol];
  // 0127: unless the company's 8-K has since settled it.
  return !!o && !overrideSession(o) && o.date < today && !settledHour(SETTLED, symbol, o.date, today);
}

/**
 * 0086: the session of the company's last dated report: the feed's row while `symbol=` still lists it, else the
 * calendar route's cached days. `symbol=` returns future dates only, so it drops the row the day after the print.
 * The cached days are the last two weeks plus Nasdaq's newest report date: cache only, about a dozen reads.
 */
async function lastReportedHour(symbol: string, lastE: any, today: string, pastDates: string[]): Promise<string | undefined> {
  if (lastE && (lastE.epsActual != null || lastE.revenueActual != null)) return lastE.hour;
  const days = Array.from(new Set([...lookbackDays(today, addDays(today, -14), 14), ...pastDates.slice(0, 1).filter((d) => d < today)])).sort().reverse();
  const found = await Promise.all(days.map(async (d) => {
    try {
      const rows = await cachedDayRows(d);
      return rows ? rows.find((x) => x.s === symbol && !x.ns && (x.eA != null || x.rA != null)) ?? null : null;
    } catch { return null; }
  }));
  // 0127: the cached day rows are the raw feed's; a report day the company's 8-K settled reads the filing's session.
  const hit = found.find((e) => e != null);
  return hit ? (settledHour(SETTLED, symbol, hit.d, today) ?? hit.h) || undefined : undefined;
}

/**
 * 0087: one reported row through the calendar's pre-report step (`preReportDay`'s `applyPreReport`): the snapshot, else
 * Nasdaq's same-basis consensus and actual, from the same cached day read the calendar makes. Only rows that step could
 * change (an estimate to swap, in dollars or with a snapshot): non-USD and estimate-less rows never wait on Nasdaq. A
 * failed Nasdaq read leaves the row as the calendar would (Finnhub's figures).
 */
async function preReportRow(symbol: string, row: DayRow, today: string, ctx: ExecutionContext): Promise<DayRow> {
  const snap = await readSnap(row.date);
  if (row.eE == null && row.rE == null) return row;
  if (!snap[symbol] && (!usdEstimates(symbol) || row.eE == null)) return row;
  const nq = await nasdaqDay(row.date, today, ctx).catch(() => null);
  const ev: EarningsEvent = { s: symbol, d: row.date, h: row.hour as Session, q: row.quarter, y: row.year, eE: row.eE, eA: row.eA, rE: row.rE, rA: row.rA, t: 1 } as EarningsEvent;
  const [e] = applyPreReport([ev], snap, nq?.e ?? {}, usdEstimates, false, nq?.a).events;
  // Nasdaq's fields come from this pass only, never left over from the row's earlier one.
  const { nE: _nE, nA: _nA, pr: _pr, ...base } = row;
  return { ...base, eE: e.eE, rE: e.rE, ...(e.nE != null ? { nE: e.nE } : {}), ...(e.nA !== undefined ? { nA: e.nA } : {}), ...(e.pr ? { pr: e.pr } : {}) };
}

/** The pending quarter's row in the cached calendar days (fresh, else the last good copy), newest day first. */
async function passedRow(symbol: string, q: { quarter: number; year: number }, days: string[]): Promise<EarningsEvent | null> {
  const found = await Promise.all(days.map(async (d) => {
    try {
      const evs = (await cachedDayRows(d)) ?? [];
      return evs.find((e) => e.s === symbol && !e.ns && e.q === q.quarter && e.y === q.year) ?? null;
    } catch { return null; }
  }));
  return found.find((e) => e != null) ?? null;
}

// ── /api/macro ─────────────────────────────────────────────────────────
const RELEASES: { id: number; key: string; name: string; kind: MacroEvent["kind"]; blurb: string }[] = [
  { id: 50, key: "jobs", name: "Jobs report", kind: "jobs", blurb: "How many jobs the economy added last month, plus the unemployment rate. Strong hiring can mean higher rates for longer." },
  { id: 10, key: "cpi", name: "CPI inflation", kind: "inflation", blurb: "How fast consumer prices are rising. Hotter-than-expected readings tend to hit growth stocks hardest." },
  { id: 46, key: "ppi", name: "PPI", kind: "inflation", blurb: "Inflation at the wholesale level — an early hint at where consumer prices are heading." },
  { id: 54, key: "pce", name: "PCE inflation", kind: "inflation", blurb: "The Fed's preferred inflation gauge. It moves rate expectations." },
  { id: 9, key: "retail", name: "Retail sales", kind: "consumer", blurb: "Are shoppers still spending? Consumer spending is about two-thirds of the US economy." },
  { id: 53, key: "gdp", name: "GDP growth", kind: "growth", blurb: "The broadest scorecard of the economy's growth over a quarter." },
  { id: 192, key: "jolts", name: "Job openings", kind: "jobs", blurb: "How many positions employers are trying to fill — a read on labor-market tightness." },
];

async function macro(env: Env, ctx: ExecutionContext): Promise<Response> {
  const warnings: string[] = [];
  const today = iso(todayNY());
  const horizon = addDays(today, 150);
  const events: MacroEvent[] = [];
  const rel = await Promise.allSettled(
    RELEASES.map((r) =>
      cached(`fred:${r.id}:${today}`, 43200, ctx, () =>
        getJson<any>(`https://api.stlouisfed.org/fred/release/dates?release_id=${r.id}&realtime_start=${addDays(today, -40)}&realtime_end=${horizon}&include_release_dates_with_no_data=true&file_type=json&api_key=${env.FRED_API_KEY}`),
      ).then((d) => ({ r, dates: (d.release_dates ?? []).map((x: any) => x.date as string) })),
    ),
  );
  for (const x of rel) {
    if (x.status !== "fulfilled") continue;
    for (const date of x.value.dates) events.push({ key: x.value.r.key, name: x.value.r.name, date, kind: x.value.r.kind, blurb: x.value.r.blurb });
  }
  if (rel.some((x) => x.status === "rejected")) warnings.push("Some economic release dates couldn't be loaded.");
  for (const f of FOMC) events.push({ key: "fomc", name: "FOMC decision", date: f.date, kind: "fed", blurb: `The Federal Reserve announces interest rates at 2:00 PM ET${f.sep ? ", with fresh economic projections (the 'dot plot')" : ""}.${f.tentative ? " Date is tentative." : ""}` });
  events.sort((a, b) => cmp(a.date, b.date));

  let mood: MacroResponse["mood"] = null;
  try {
    mood = await cached(`mood:v1:${today}:${new Date().getUTCHours()}`, 3600, ctx, () => marketMood(ctx));
  } catch {
    warnings.push("Market Mood is resting — price data didn't load.");
  }
  // 0166: how far FRED's schedule reaches. Unknown when a read failed, so the warning above speaks alone.
  const knownThrough = rel.some((x) => x.status === "rejected") ? null : macroKnownThrough(events, horizon);
  const body: MacroResponse = { events, mood, holidays: HOLIDAYS, knownThrough, asOf: new Date().toISOString(), warnings };
  return json(body, 900);
}

/** Market Mood: our own fear↔greed gauge, built the Market Digest way — explainable components, each 0-100. */
async function marketMood(ctx: ExecutionContext): Promise<NonNullable<MacroResponse["mood"]>> {
  const syms = ["SPY", "^VIX", "RSP", "HYG", "LQD", "TLT"] as const;
  const series = await Promise.all(syms.map((s) => candles(s, "1y", ctx)));
  const [spy, vix, rsp, hyg, lqd, tlt] = series.map((s) => s.c);
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const ret = (xs: number[], n: number, end: number) => (xs[end] / xs[end - n] - 1) * 100;

  const at = (back: number): MoodComponent[] => {
    const cut = (xs: number[]) => xs.slice(0, xs.length - back);
    const s = cut(spy), v = cut(vix), r = cut(rsp), h = cut(hyg), l = cut(lqd), t = cut(tlt);
    const e = (xs: number[]) => xs.length - 1;
    const ma125 = sma(s, 125) ?? s[e(s)];
    const mom = ((s[e(s)] - ma125) / ma125) * 100;
    const vma = sma(v, 50) ?? v[e(v)];
    const vixRel = ((v[e(v)] - vma) / vma) * 100;
    const breadth = ret(r, 20, e(r)) - ret(s, 20, e(s));
    const credit = ret(h, 20, e(h)) - ret(l, 20, e(l));
    const haven = ret(s, 20, e(s)) - ret(t, 20, e(t));
    const strength = rsi(s.slice(-120)) ?? 50;
    return [
      { key: "momentum", label: "Momentum", score: clamp(50 + mom * 6), reading: `S&P ${mom >= 0 ? "+" : ""}${mom.toFixed(1)}% vs 125-day avg`, why: "Stocks well above their half-year average signal confidence; well below signals fear." },
      { key: "volatility", label: "Volatility", score: clamp(50 - vixRel * 1.6), reading: `VIX ${v[e(v)].toFixed(1)} (${vixRel >= 0 ? "+" : ""}${vixRel.toFixed(0)}% vs 50-day)`, why: "The VIX is the market's 'fear gauge' — it spikes when investors pay up for protection." },
      { key: "breadth", label: "Breadth", score: clamp(50 + breadth * 10), reading: `Equal-weight ${breadth >= 0 ? "leads" : "lags"} by ${Math.abs(breadth).toFixed(1)} pts`, why: "When the average stock keeps up with the giants, the rally is broad and healthy." },
      { key: "credit", label: "Junk bond demand", score: clamp(50 + credit * 18), reading: `High-yield ${credit >= 0 ? "beats" : "trails"} investment-grade by ${Math.abs(credit).toFixed(1)} pts`, why: "Investors reach for riskier bonds when they feel safe — and flee them when they don't." },
      { key: "haven", label: "Safe-haven demand", score: clamp(50 + haven * 5), reading: `Stocks ${haven >= 0 ? "beat" : "trail"} Treasuries by ${Math.abs(haven).toFixed(1)} pts (20d)`, why: "Money rushing into Treasuries is a classic sign of fear." },
      { key: "strength", label: "Price strength", score: clamp(strength * 1.15 - 7), reading: `S&P RSI ${strength.toFixed(0)}`, why: "RSI above 70 means stocks are running hot; under 30 means washed out." },
    ];
  };
  const score = (cs: MoodComponent[]) => Math.round(cs.reduce((a, c) => a + c.score, 0) / cs.length);
  const components = at(0);
  const history: number[] = [];
  for (let b = 59; b >= 0; b--) history.push(score(at(b)));
  const s = score(components);
  const label = s < 25 ? "Extreme fear" : s < 45 ? "Fear" : s <= 55 ? "Neutral" : s <= 75 ? "Greed" : "Extreme greed";
  return { score: s, label, components, history };
}

// ── Share metadata: crawlers don't run JS, so rewrite <head> at the edge per URL ──
const PAGES: Record<string, { title: string; desc: string; image?: string; kids?: boolean }> = {
  "/": { title: "Metaphases · Every earnings report, phase by phase", desc: "Who reports, when, how they've moved before — and how much of your money rides on it. A calmer, deeper earnings calendar." },
  "/watchlist": { title: "Your watchlist, in phases · Metaphases", desc: "Every company you track: when it reports next, its setup and Compass grades, and whether it's under your buy price." },
  "/compass": { title: "Compass: what reports with your money · Metaphases", desc: "Paste your stocks and funds. See which earnings reports actually move your money over the next two months — looking through your ETFs." },
  "/retrace": { title: "Retrace: how the reports really landed · Metaphases", desc: "Every report this month graded against Wall Street's consensus: beat rates, sector scorecards, the biggest surprises." },
  "/learn": { title: "Learn the language of earnings · Metaphases", desc: "EPS, consensus, typical move, P/E, RSI — every term on Metaphases in plain English." },
  "/today": { title: "Today, in 60 seconds · Metaphases", desc: "The market's mood, the reports that touch your money and this week's big event — in plain English, one swipe at a time." },
  "/check": { title: "Hype Check: saw a stock on socials? · Metaphases", desc: "Paste a TikTok, Instagram or X caption. See what the company actually does, when it reports, how wild it swings and the red flags — before you buy. Never advice." },
  "/kids": { title: "Metaphases Kids — money, explained for kids", desc: "One-minute lessons, a lemonade-stand game and a pretend piggy bank that follows real prices. For ages 8–12. No ads, no sign-up, nothing to buy.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/start": { title: "Luna's Lemonade Stand — learn money by playing", desc: "Run a lemonade stand to learn what a company, a share, a price and a report card are. A free game for ages 8–12, with no ads.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/app": { title: "Moon Club for iPhone & iPad — money, explained for kids", desc: "Luna's money club as a native iPhone and iPad app: quests, one-minute lessons and a pretend piggy bank. On-device AI, no ads, no accounts, no tracking.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/privacy": { title: "Privacy · Metaphases Kids and Moon Club", desc: "Privacy policy for Moon Club and Metaphases Kids. No accounts, no ads, no tracking: what stays on the device, what leaves it and why.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/support": { title: "Moon Club help & support", desc: "Answers for grown-ups about Moon Club and Metaphases Kids: pretend money, Ask Luna, the grown-up check, Family League codes, lesson packs, resetting progress, plus a contact form.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/school": { title: "Moon School — one-minute money lessons for kids", desc: "93 tiny lessons on money, earning, saving, spending, borrowing, companies, shares, report cards, charts and why prices move, with worked examples, growth pictures and sorting games. Read aloud, for ages 6–11.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/guess": { title: "Guess the Report Card — a kids' game with real companies", desc: "Will a company kids know beat or miss its report card? Guess, then see why. Pretend money only, for ages 6–11, no ads.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/piggy": { title: "The Pretend Piggy Bank — practise with real prices", desc: "$1,000 of pretend coins across up to five companies kids know, following real prices. Learn why spreading out is safer. No real money.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/world": { title: "Market World — a money map for kids", desc: "Cross seven lands one stop at a time: money, saving, candles, trends, patterns and report cards. Earn stars, beat the Captain's Quiz. Pretend money only, for ages 6–11, no ads.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/gamenight": { title: "Moon Club Game Night — two players, one phone", desc: "Guess the same report cards head to head and let Luna keep score. In the Moon Club app for iPhone and iPad. Pretend money, no ads.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/garden": { title: "The Moon Garden — plant points, watch them grow", desc: "Kids plant the Moon points they earned in companies they know and watch real daily prices move them. Points only, never money. In the Moon Club app.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/league": { title: "You're invited to a Moon Club family league", desc: "Compare guesses on companies' report cards with family. The code holds only companies, dates and guesses, and a grown-up adds it.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/kids/pack": { title: "A Moon Club lesson pack", desc: "New one-minute money lessons and a new island on the Moon Club map, checked by a teacher and a markets expert. A grown-up turns it on.", image: `${SITE}${BASE}/og-kids.png`, kids: true },
  "/w": { title: "A shared watchlist · Metaphases", desc: "Someone shared a list of companies with you. Open it to see when each one reports, how it has moved before, and add them to your own watchlist." },
  "/about": { title: "Where Metaphases comes from · Metaphases", desc: "A calmer earnings calendar with a memory: the best ideas from Market Digest and Compass, free, explained, never advice. Data, lineage and how the agents keep it running." },
};

/** The `?day=` / `/d/` unfurl's rows: every dated report (popular first, then by market cap; 0109) and the rows a
 *  holiday's feed projects there (0067). A cold day costs one cached calendar read; callers keep to `dayCardInRange`. */
async function dayShareRows(day: string, env: Env, ctx: ExecutionContext): Promise<{ evs: EarningsEvent[]; unconfirmed: string[] }> {
  const today = iso(todayNY());
  const withSupp = mergeSupplement(await calendarDay(day, env, ctx), await readSuppShared(env, ctx, today), day, day, () => true, today);
  // 0072 (and 0064): a projection that never happened, or one on a holiday, isn't counted. Cache only here.
  const moved = flagClosed(withoutListed(applyToEvents(withSupp, OVERRIDES, day, day, today, (s) => s in U), FISCAL, today));
  const base = await preReportMoved(moved, today, ctx, false).catch(() => moved);
  const past = await settlePast(base, today, ctx, false).catch(() => base);
  // 0184: the sessions the company's filings settled, as on the calendar (its 8-K for a report day, its habit for one ahead).
  // 0185: and never a projection weeks before the company's usual day for that quarter.
  const settled = withoutEarly(applySettledFigures(applyFiledHabit(applySettledEvents(await oneRowInRange(past, day, day, today, ctx).catch(() => oneReportOneRow(past.filter((e) => e.d === day))), SETTLED, today), SETTLED, today, overrideCall(today), recordHabit(today)), FIGURES, today, estCur), SAME_Q, today);
  const byCap = (a: EarningsEvent, b: EarningsEvent) => (U[b.s]?.mc ?? 0) - (U[a.s]?.mc ?? 0);
  // 0109: every dated row counts, popular ones named first, so the unfurl's total is the drawer's "in all".
  const evs = withoutGone(settled, DELISTED).filter((e) => !unconfirmedRow(e, today)).sort((a, b) => (b.t ? 1 : 0) - (a.t ? 1 : 0) || byCap(a, b));
  // 0067: on a holiday the title says the market is closed and the feed's rows there are named as unconfirmed.
  const unconfirmed = withoutGone(settled, DELISTED).filter((e) => e.t && e.c).sort(byCap).map((e) => e.s);
  return { evs, unconfirmed };
}

export async function shareMeta(url: URL, env: Env, ctx: ExecutionContext): Promise<{ title: string; desc: string; image?: string; kids?: boolean; ttl?: number } | null> {
  const path = url.pathname.slice(BASE.length) || "/";
  const t = path.match(/^\/t\/([A-Za-z.\-]{1,10})$/)?.[1] ?? url.searchParams.get("t");
  if (t) {
    const sym = t.toUpperCase();
    try {
      const { data: d, ttl } = await tickerEntry(sym, env, ctx);
      const name = d.profile?.name ?? U[sym]?.n ?? delistedName(DELISTED, sym) ?? sym;
      // 0224: a company that stopped trading (or a renamed ticker) unfurls as that, never as a report to come.
      if (d.gone) return { title: goneTitle(sym, d.gone), desc: d.gone.note, image: `${SITE}${BASE}/og/t/${sym}.png`, ttl };
      const title = tickerShareTitle(sym, name, d.next, d.justReported);
      const desc = tickerShareDesc(name, d);
      // 0043: an unfurl built from a degraded sheet (or a stand-in) is cached no longer than the sheet itself.
      return { title, desc, image: `${SITE}${BASE}/og/t/${sym}.png`, ttl };
    } catch { return { title: `${sym} earnings · Metaphases`, desc: PAGES["/"].desc, ttl: SHEET_DEGRADED_TTL }; }
  }
  // 0009: the day share URL (/d/YYYY-MM-DD) and the drawer's ?day= link unfurl the same way, with the day's card.
  const dayPath = path.match(SHARE_DAY);
  const day = dayPath ? dayPath[1] : url.searchParams.get("day");
  if (dayPath && !isRealDay(day)) return { title: "That date isn't on the calendar · Metaphases", desc: "This link's date isn't a real day. Open the calendar to see who reports this week." };
  if (isRealDay(day)) {
    const today = iso(todayNY());
    const label = dayLabel(day, today);
    // 0009 review: outside the feed's reach (a month back) a day would read "0 earnings", which isn't true; and a far-off
    // date isn't worth a calendar read per crawler hit. Those unfurl with the date and the site's own card.
    if (!dayCardInRange(day, today)) return { title: `Earnings on ${label} · Metaphases`, desc: PAGES["/"].desc };
    const image = `${SITE}${BASE}/og/d/${day}.png`;
    try {
      const { evs, unconfirmed } = await dayShareRows(day, env, ctx);
      return { ...dayShareText(label, closedDay(day), evs.map((e) => e.s), unconfirmed), image };
    } catch { const h = closedDay(day); return { ...(h ? dayShareText(label, h, [], []) : { title: `Earnings on ${label} · Metaphases`, desc: PAGES["/"].desc }), image }; }
  }
  // 0016: a shared watchlist unfurls with its count and the next three reporters; junk or empty lists get the generic page.
  if (path === "/w") {
    const syms = parseWatchShare(url.searchParams.get("s"), (s) => s in U);
    if (!syms.length) return PAGES["/w"];
    const today = iso(todayNY());
    const next = await feedNext(syms, env, ctx, today).catch(() => null);
    return { ...watchShareText(syms, next, today), ttl: next ? 300 : 60 };
  }
  if (path.startsWith("/kids/")) {
    const pre = ["/kids/school/", "/kids/league/", "/kids/pack/", "/kids/world/"].find((x) => path.startsWith(x));
    return PAGES[path] ?? (pre ? PAGES[pre.slice(0, -1)] : PAGES["/kids"]);
  }
  return PAGES[path] ?? null;
}

/** Box Office analytics: the loader, last in <body>, on grown-up pages only. Never on the kids area (Moon Club). */
export function withInsights(res: Response, p: string): Response {
  if (isKidsPath(p) || typeof HTMLRewriter === "undefined" || !(res.headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) return res;
  return new HTMLRewriter().on("body", { element(el) { el.append(INSIGHTS_TAG, { html: true }); } }).transform(res);
}

async function page(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  // Fetch the directory URL, not index.html: the asset layer 307s "index.html" to its directory.
  // 0036: unconditionally (no If-None-Match), so the shell is always a full 200 HTML response that carries the
  // CSP. A 304 has no Content-Type, and would let a pre-CSP cached copy keep running without the policy.
  const res = await env.ASSETS.fetch(new Request(new URL(`${BASE}/`, url), { method: "GET" }));
  const meta = await shareMeta(url, env, ctx);
  const p = url.pathname.slice(BASE.length) || "/";
  if (!meta) return withInsights(res, p);
  const canonical = `${SITE}${url.pathname}${url.search}`;
  const set = (attr: string) => ({ element(el: Element) { el.setAttribute(attr, attr === "href" ? canonical : el.getAttribute("property")?.endsWith("description") || el.getAttribute("name")?.endsWith("description") ? meta.desc : el.getAttribute("property") === "og:url" ? canonical : meta.title); } });
  return new HTMLRewriter()
    .on("title", { element(el) { el.setInnerContent(meta.title); } })
    .on('meta[property="og:title"], meta[name="twitter:title"]', set("content"))
    .on('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', set("content"))
    .on('meta[property="og:url"]', set("content"))
    .on('link[rel="canonical"]', set("href"))
    .on('meta[property="og:image"], meta[name="twitter:image"]', { element(el) { if (meta.image) el.setAttribute("content", meta.image); } })
    .on('meta[property="og:image:alt"]', { element(el) { if (meta.image) el.setAttribute("content", meta.title); } })
    // Kids pages wear Luna: their own favicon, home-screen icon and app title.
    .on('link[rel="icon"]', { element(el) { if (meta.kids) el.setAttribute("href", el.getAttribute("type") === "image/png" ? `${BASE}/kids-icon-512.png` : `${BASE}/kids-icon.svg`); } })
    .on('link[rel="apple-touch-icon"]', { element(el) { if (meta.kids) el.setAttribute("href", `${BASE}/kids-apple-touch-icon.png`); } })
    .on('meta[name="apple-mobile-web-app-title"]', { element(el) { if (meta.kids) el.setAttribute("content", "Moon Club"); } })
    // Box Office analytics, last in <body>: grown-up pages only, never the kids area.
    .on("body", { element(el) { if (!meta.kids && !isKidsPath(p)) el.append(INSIGHTS_TAG, { html: true }); } })
    .transform(new Response(res.body, { status: 200, headers: (() => { const h = new Headers(res.headers); h.set("Content-Type", "text/html; charset=utf-8"); h.set("Cache-Control", `public, max-age=${Math.min(300, meta.ttl ?? 300)}`); return h; })() }));
}

// ── /api/quotes?s=AAPL,DIS: batched live prices (Kids piggy bank). Cheap on purpose: each symbol is
// one small cached Finnhub quote (2 min), at most 10 per request, a few at a time (LESSONS: 1102). ──
async function quotes(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const syms = Array.from(new Set((url.searchParams.get("s") ?? "").toUpperCase().split(/[,\s]+/).filter((x) => /^[A-Z.\-]{1,10}$/.test(x)))).slice(0, 10);
  const results = await pool(syms, 4, (sym) =>
    cached<any>(`fh:quote?symbol=${sym}`, 120, ctx, () => getJson(`${FH}/quote?symbol=${sym}&token=${env.FINNHUB_API_KEY}`)),
  );
  const out: Record<string, { price: number; changePct: number; prevClose: number }> = {};
  const warnings: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value?.c) out[syms[i]] = { price: r.value.c, changePct: r.value.dp ?? 0, prevClose: r.value.pc ?? r.value.c };
    else warnings.push(`No price for ${syms[i]} right now.`);
  });
  return json({ quotes: out, asOf: new Date().toISOString(), warnings }, 120);
}

// ── /api/kids/candles: daily candles + volume for Moon Club's Market World (kid-known companies only) ──
// Read-only public prices; the request carries nothing about the child. Shape matches MoonClubCore.CandleBundle.
async function kidsCandles(url: URL, ctx: ExecutionContext): Promise<Response> {
  const allowed = new Set(KID_COMPANIES.map((c) => c.s));
  const syms = Array.from(new Set((url.searchParams.get("s") ?? "").toUpperCase().split(/[,\s]+/))).filter((s) => allowed.has(s)).slice(0, 8);
  const results = await pool(syms, 3, (sym) => cached<any>(`ykc:${sym}`, 21600, ctx, async () => {
    const d = await getJson<any>(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(sym))}?range=1y&interval=1d`, UA);
    const r = d.chart.result[0], q = r.indicators.quote[0];
    const out = { s: sym, d: [] as string[], o: [] as number[], h: [] as number[], l: [] as number[], c: [] as number[], v: [] as number[] };
    const r2 = (x: number) => Math.round(x * 100) / 100;
    r.timestamp.forEach((t: number, i: number) => {
      if (q.close[i] == null || q.open[i] == null) return;
      out.d.push(nyDate(t)); out.o.push(r2(q.open[i])); out.h.push(r2(q.high[i])); out.l.push(r2(q.low[i])); out.c.push(r2(q.close[i])); out.v.push(q.volume[i] ?? 0);
    });
    return out;
  }));
  const series = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  return json({ asOf: new Date().toISOString(), series, warnings: syms.length > series.length ? ["Some charts are unavailable right now."] : [] }, 3600);
}

// ── /api/kids/why?s=SYM&range=1d|5d: "Why did it move?" clues for a kid-known company ─────────
// Inputs come only from data we already use: Yahoo daily closes (the stock, SPY, its sector ETF, plus
// dividend cut-off days) and Nasdaq's report-card history. No Finnhub call, so it can't eat the free
// tier's 60/min budget. The explanation is computed by shared/kidsWhy.ts; it never invents news.
async function kidsDaily(sym: string, ctx: ExecutionContext): Promise<DailySeries & { div: { date: string; amount: number }[] }> {
  return cached(`ykw:${sym}`, 1800, ctx, async () => {
    const d = await getJson<any>(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(sym))}?range=3mo&interval=1d&events=div`, UA);
    const r = d.chart.result[0], q = r.indicators.quote[0];
    const out = { d: [] as string[], c: [] as number[], div: [] as { date: string; amount: number }[] };
    r.timestamp.forEach((t: number, i: number) => { if (q.close[i] != null) { out.d.push(nyDate(t)); out.c.push(Math.round(q.close[i] * 100) / 100); } });
    for (const v of Object.values<any>(r.events?.dividends ?? {})) if (v?.amount && v?.date) out.div.push({ date: nyDate(v.date), amount: v.amount });
    return out;
  });
}
async function kidsWhy(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const s = (url.searchParams.get("s") ?? "").toUpperCase();
  const range: WhyRange = url.searchParams.get("range") === "5d" ? "5d" : "1d";
  const co = KID_BY_SYMBOL[s];
  if (!co) return json({ error: "Pick a company from Moon Club's list.", warnings: [] }, 0);
  const warnings: string[] = [];
  const settle = async <T>(label: string, p: Promise<T>): Promise<T | null> => { try { return await p; } catch { warnings.push(label); return null; } };
  const g = groupFor(s);
  const today = iso(todayNY());
  const [stock, spy, sector, nq, fhCal] = await Promise.all([
    settle("We couldn't get this company's prices right now.", kidsDaily(s, ctx)),
    settle("We couldn't see the whole market right now.", kidsDaily("SPY", ctx)),
    g ? settle("We couldn't see its group right now.", kidsDaily(g.etf, ctx)) : Promise.resolve(null),
    settle("We couldn't see its report cards right now.", cached<any>(`nq:surprise:${s}`, 43200, ctx, () => nqSurprise(s))),
    // One Finnhub call per company per day (cached 24 h): only for the report's session (before the open /
    // after the close), so a report isn't credited with a move that came before it.
    settle("We couldn't see when it reports.", cached<any>(`fh:why-hour:${s}:${today}`, 86400, ctx, () => getJson(`${FH}/calendar/earnings?symbol=${s}&from=${addDays(today, -40)}&to=${addDays(today, 120)}&token=${env.FINNHUB_API_KEY}`))),
  ]);
  // Company-announced dates and sessions first, as on the sheet (0013/0050).
  const cal: any[] = companyRows(s, fhCal?.earningsCalendar ?? [], today);
  // 0057: the same habit as the sheet (Finnhub's next, Nasdaq's listing for that date, Finnhub's last).
  const up = cal.filter((e) => e.date >= today).sort((x, y) => cmp(x.date, y.date))[0];
  const last = cal.filter((e) => e.date < today).sort((x, y) => cmp(y.date, x.date))[0];
  const nqUp = up && !up.source && up.hour !== "dmh" ? (await nasdaqDayOnDemand(up.date, today, ctx, env))?.[s] : undefined;
  const nqRows = (nq?.data?.earningsSurpriseTable?.rows ?? []) as any[];
  // 0060: a session the two calendars disagree on is settled by the stock's own past moves, as on the sheet, or left unknown.
  const contested = !!up && !up.source && isContested(up.hour, nqUp);
  const closeOn = (day: string, off: number) => { const d = stock?.d ?? [], i = d.indexOf(day); return i < 0 ? null : stock?.c[i + off] ?? null; };
  const nqDates = nqRows.map((r) => nqDate(r.dateReported)).filter((d): d is string => d != null);
  // 0183: the company's own filings first, as on the sheet (0219: then its committed record, for a feed-timed row).
  const filedHabit = settledHabit(SETTLED, s, nqDates, today)
    ?? (up && !up.source && (up.hour === "bmo" || up.hour === "amc") ? recordHabit(today)(s, up.date) : undefined);
  // 0086: a projected session the last dated report contradicts is settled the same way as on the sheet.
  const upLast = !contested && projectedTimed(up, today) ? await lastReportedHour(s, last, today, nqDates) : undefined;
  const upFix = !contested && projectedTimed(up, today) ? projectedSession(up.hour, upLast, nqDates, closeOn, filedHabit) : null;
  // 0088: an unsettled projection never blanks the sessions of past dated reports.
  let habit: Session = contested
    ? contestedSession(up.hour as Session, nqUp as Session, nqDates, closeOn, filedHabit)
    : upFix === "" ? sessionHabit(upLast ?? last?.hour, nqUp, undefined) : sessionHabit(upFix ?? up?.hour, nqUp, last?.hour);
  // 0090: the same fallback as the sheet when the next session is unknown for any other reason.
  if (!habit && !contested) habit = pastSession(sessionlessDated(s, today) ? undefined : upLast ?? (await lastReportedHour(s, last, today, nqDates)), nqUp, nqDates, closeOn, filedHabit);
  const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,]/g, "")); return Number.isFinite(n) ? n : null; };
  const reports = nqRows.map((r) => {
    const [mm, dd, yy] = String(r.dateReported).split("/");
    const date = `${yy}-${(mm ?? "").padStart(2, "0")}-${(dd ?? "").padStart(2, "0")}`;
    const row = cal.find((e) => e.date === date);
    // 0127: a report day the company's 8-K settled reads the filing's session first.
    const hour = settledHour(SETTLED, s, date, today) ?? (row?.source ? row.hour || "" : contested ? habit : row?.hour || habit);
    return { date, eA: num(r.eps), eE: num(r.consensusForecast), hour: (hour || "") as "bmo" | "amc" | "dmh" | "" };
  });
  const input = buildWhyInput({ s, nick: co.nick, range, stock, spy, sector, reports, dividends: stock?.div ?? [] });
  return json({ input, why: whyMoved(input, today), warnings }, 900);
}

// ── /api/kids/packs: the curated lesson-pack channel (signed, reviewed packs only) ─────────────
// The app verifies each pack's Ed25519 signature against the public key it ships with, and a grown-up
// turns a pack on behind the gate. Bodies are JSON.stringify of the committed pack — the exact bytes
// scripts/sign-packs.ts signed (packs/channel.json holds the signatures).
const CHANNEL_PACKS: Record<string, unknown> = { "guest-coach-nova": guestNova };
function kidsPacks(p: string): Response {
  if (p === "/api/kids/packs") return json({ format: 1, publicKey: channel.publicKey, packs: channel.packs.filter((x) => x.ready && CHANNEL_PACKS[x.id]) }, 3600);
  const id = p.slice("/api/kids/packs/".length).replace(/\.json$/, "");
  const entry = channel.packs.find((x) => x.id === id);
  if (!entry || !entry.ready || !CHANNEL_PACKS[id]) return json({ error: "No such pack." }, 0);
  return new Response(JSON.stringify(CHANNEL_PACKS[id]), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600", "x-pack-sig": entry.sig } });
}

/** One cached Finnhub `symbol=` call per company (the same cache as /api/ics), company dates applied: each symbol's
 *  next report on or after today. Only the first `WATCH_SHARE_LOOKUP` symbols are read: page loads run this too, and
 *  three subrequests a cold symbol (match, fetch, put) against Workers Free's 50 (LESSONS 2026-11-27) and Finnhub's
 *  60/min would not survive 40. No 429 retries and one deadline, so the shell's first byte never waits on the feed.
 *  Null if any call failed or ran late, so an unfurl never names a wrong "next up". */
async function feedNext(syms: string[], env: Env, ctx: ExecutionContext, today: string): Promise<ShareNext[] | null> {
  const to = addDays(today, 120);
  const look = syms.slice(0, WATCH_SHARE_LOOKUP);
  const signal = AbortSignal.timeout(2500);
  const read = pool(look, 4, (sym) =>
    cached<any>(`fh:ics:${sym}:${today}`, 21600, ctx, async () => {
      const r = await fetch(`${FH}/calendar/earnings?symbol=${sym}&from=${today}&to=${to}&token=${env.FINNHUB_API_KEY}`, { signal });
      if (!r.ok) throw new Error(`finnhub ${r.status}`);
      return r.json();
    }),
  );
  const results = await Promise.race([read, new Promise<null>((ok) => setTimeout(() => ok(null), 2600))]);
  if (!results || results.some((r) => r.status !== "fulfilled")) return null;
  const out: ShareNext[] = [];
  results.forEach((r, i) => {
    const sym = look[i];
    const rows = applyToRows(sym, (r as PromiseFulfilledResult<any>).value?.earningsCalendar ?? [], OVERRIDES, today).filter((e) => e.date >= today && !goneRow(DELISTED, sym, e.date) && !listedDrop(FISCAL, sym, { date: e.date, session: e.hour || "", source: e.source }, today)).sort((a, b) => cmp(a.date, b.date));
    const e = rows[0];
    // 0185: a projection weeks before the company's usual day for that quarter: no "next up" date for it.
    if (e && !e.source && earlyRow({ s: sym, d: e.date, eA: e.epsActual ?? null, rA: e.revenueActual ?? null }, SAME_Q, today)) return;
    // 0064: a feed date on a market holiday is never a dated report, so it's said as unconfirmed, like the page does.
    if (e) out.push({ s: sym, date: e.date, ...(isProjected({ date: e.date, session: e.hour || "", source: e.source }, today) || (!e.source && closedDay(e.date)) ? { projected: true } : {}) });
  });
  return out;
}

// ── /api/ics: subscribe to a watchlist's report dates in any calendar app ──
async function ics(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const syms = Array.from(new Set((url.searchParams.get("s") ?? "").toUpperCase().split(/[,\s]+/).filter((x) => /^[A-Z.\-]{1,10}$/.test(x)))).slice(0, 50);
  const today = iso(todayNY());
  const to = addDays(today, 120);
  const results = await pool(syms, 6, (sym) =>
    cached<any>(`fh:ics:${sym}:${today}`, 21600, ctx, () => getJson(`${FH}/calendar/earnings?symbol=${sym}&from=${today}&to=${to}&token=${env.FINNHUB_API_KEY}`)),
  );
  // 0062: the cached 0015 window (no new upstream calls). A session Nasdaq lists differently on the same day isn't
  // stated in the summary.
  const nqWin = await nasdaqWindow(today, ctx, false, undefined, env).catch(() => null);
  // 0104: the sheet's session verdicts, so a session Nasdaq leads on reads the same as on the calendar and the sheet.
  const leads = syms.length ? await readLeads(env) : null;
  const items: IcsItem[] = [];
  results.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const sym = syms[i];
    for (const e of applyToRows(sym, r.value?.earningsCalendar ?? [], OVERRIDES, today)) {
      if (e.date < today) continue;
      // 0224: a company that stopped trading has no report to subscribe to.
      if (goneRow(DELISTED, sym, e.date)) continue;
      // 0163: the old habit's projection for a company that changed its fiscal year isn't a date.
      if (listedDrop(FISCAL, sym, { date: e.date, session: e.hour || "", source: e.source }, today)) continue;
      let feedH = (e.hour || "") as Session;
      // 0108: a company date with no session (nor one its call time settles) takes Nasdaq's timed listing that day, expected.
      const nqFill = nqWin && e.source && !feedH && e.date > today ? companyDayFill({ s: sym, d: e.date, h: "" } as EarningsEvent, nqWin).h : "";
      if (nqFill) feedH = nqFill;
      // 0189: still none (Nasdaq down, or the report day itself, where its fill stops): the company's filed habit, as
      // the calendar's `applyFiledHabit` does, marked expected. Never an evening habit beside a market-hours call.
      let filedDated = false;
      if (e.source && !feedH && e.date >= today && e.epsActual == null && e.revenueActual == null) {
        const filed = settledHour(SETTLED, sym, e.date, today) ?? filedHabitBefore(SETTLED, sym, e.date, today);
        if (filed && !(filed === "amc" && overrideCall(today)(sym) && !settledHour(SETTLED, sym, e.date, today))) { feedH = filed; filedDated = !settledHour(SETTLED, sym, e.date, today); }
      }
      const c = nqWin && !e.source ? crossOne(sym, e.date, feedH, nqWin) : null;
      // 0185: a projection weeks before the company's usual day for that quarter isn't put in anyone's calendar.
      if (!e.source && c?.x !== "agree" && c?.x !== "differs" && earlyRow({ s: sym, d: e.date, eA: e.epsActual ?? null, rA: e.revenueActual ?? null }, SAME_Q, today)) continue;
      const sl = !e.source && !closedDay(e.date) ? leadFor(leads, sym, e.date, feedH, today, c) : null;
      let contestedH = c?.x === "differs" && c.xd === e.date && !!c.xh;
      // 0184: the session the company's recent 8-Ks settled beats the feed's (a projection always; inside the confirm
      // horizon only when Nasdaq doesn't back the feed), as on the calendar: the usual time, so `expected`.
      let filedH = false;
      if (!e.source && !sl && !closedDay(e.date) && e.epsActual == null && (feedH === "bmo" || feedH === "amc")) {
        const filed = filedHabitBefore(SETTLED, sym, e.date, today) ?? recordHabit(today)(sym, e.date); // 0219
        if (filed && filed !== feedH && (isProjected({ date: e.date, session: feedH, source: e.source }, today) || c?.x !== "agree")) {
          feedH = filed; filedH = true;
          if (contestedH && c?.xh === filed) contestedH = false; // Nasdaq's side of the contest is the filings'
        }
      }
      // 0099: the feed's timeless projection against Nasdaq's timed listing elsewhere: Nasdaq's day, still tentative.
      // 0251 (bounce 1): `projected` below (STATUS:TENTATIVE) unless the company dated it or Nasdaq lists that same day, as
      // on the calendar and the sheet. Nasdaq not answering (`c` null) fails closed.
      const lead = c?.x === "differs" && c.xd && !closedDay(e.date) && leadsNasdaq({ date: e.date, session: feedH, source: e.source }, { date: c.xd, session: c.xh ?? "" }, today) ? { date: c.xd, session: c.xh! } : null;
      items.push({ symbol: sym, name: U[sym]?.n ?? sym, date: lead?.date ?? e.date, session: lead ? "" : sl ? sl.h : contestedH ? "" : feedH, ...((sl || nqFill || filedH || filedDated) && !lead ? { expected: true } : {}), quarter: e.quarter, year: e.year, epsE: shareEps(sym, e.epsEstimate ?? null), cur: U[sym]?.ec, ...(estimateBasis(EPS_BASIS, sym) ? { estTag: BASIS_LABEL[estimateBasis(EPS_BASIS, sym)!.estimate] } : {}), url: `${SITE}${BASE}/t/${sym}`, ...(!e.source && closedDay(e.date) ? { closed: closedDay(e.date)! } : {}), ...(lead || isUnconfirmed({ date: e.date, session: e.hour || "", source: e.source }, today, !!sl || (!!c && listedSameDay({ d: e.date, ...c }))) ? { projected: true } : {}) });
    }
  });
  items.sort((a, b) => cmp(a.date, b.date));
  return new Response(buildIcs(items, new Date()), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="metaphases-earnings.ics"', "Cache-Control": "public, max-age=21600" },
  });
}

// ── /og/t/:sym.(svg|png): per-ticker share card ─────────────────────────
/** 0254: the site card, from the bundle. A share-image route that can't draw its card answers this, and it needs no
 *  subrequest: the old `env.ASSETS.fetch` fallback threw "Too many subrequests" once a cold sheet had spent the
 *  invocation's 50, and the outer handler answered 502 JSON to the unfurler. Kept 5 minutes, so the real card follows. */
function siteCard(): Response {
  return new Response(siteCardPng(), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" } });
}
/** 0254: the PNG renderer with the brand fonts already in hand. Call it **before** the card's data read, so the fonts'
 *  subrequests are never the ones refused: none once this isolate has them, 6 on a fresh isolate (the CSS and five TTF
 *  cache reads), up to 16 when this colo's font cache is cold too (five TTF fetches and puts). */
async function pngRenderer(ctx: ExecutionContext): Promise<(svg: string, width?: number) => Promise<Uint8Array>> {
  const og = await import("./og");
  const fonts = await og.loadFonts(ctx);
  return (svg, width) => og.renderPng(svg, ctx, width, fonts);
}
/** The card, and whether it was drawn from a degraded sheet or a stand-in (0043: such a card is never kept for 6 hours). */
async function cardFor(sym: string, env: Env, ctx: ExecutionContext): Promise<{ svg: string; degraded: boolean }> {
  const { data: d, built } = await tickerEntry(sym, env, ctx);
  // 0254 review: a sheet built inside the image route shares one 50-subrequest invocation with the fonts and the card's
  // own reads, and a refused read leaves no warning (it looks like a miss), so the card may be drawn from partial data
  // that reads as whole. Such a card is kept 30 s only; the card from a sheet the page or `/api/ticker` built is kept 6 h.
  return { svg: cardFromSheet(sym, d), degraded: !!built || sheetTtl(d) < SHEET_TTL };
}
function cardFromSheet(sym: string, d: TickerResponse): string {
  const when = isDated(d.next) ? fmtDay(d.next.date, { weekday: "short", month: "short", day: true }) : null;
  // 0039: once it's out (or due), the card says so instead of "Reports …" with the estimate.
  // 0224 review: a company that stopped trading has no report to come: no "reported" headline, no typical move.
  const rc = d.gone?.day ? null : reportedCard(d, iso(todayNY()));
  // 0059: a date (or time) Nasdaq lists differently is never drawn as fact: no session glyph, and the headline says so.
  // 0180: a projected date whose time is contested the same day is still "Around …" (the date is a projection too).
  const nq = !rc && when && !(d.next?.projected && d.next.nasdaq?.date === d.next.date) ? d.next?.nasdaq : undefined;
  // 0099: Nasdaq's day leads over the feed's timeless projection: drawn as unconfirmed, no session glyph.
  // 0224: a company that stopped trading is drawn as that, never as a report to come.
  const contested = d.gone?.day ? { headline: "No longer trading", session: "" as Session }
    : !rc && when && d.next?.feedDay ? { headline: `Reports ${when}, date unconfirmed`, session: "" as Session }
    : nq ? { headline: `Reports ${when}, ${nq.date === d.next!.date ? "time" : "date"} unconfirmed`, session: "" as Session }
    // 0007: a projected date is "expected around", with no session glyph.
    : !rc && when && d.next?.projected ? { headline: `Around ${when} · unconfirmed`, session: "" as Session }
    // 0050: a time only Nasdaq's calendar gives is expected, not the company's.
    : !rc && !d.justReported && when && d.next?.hs === "n" && d.next.session ? { headline: `Reports ${when}, expected ${SESSION_PLAIN[d.next.session]}` }
    // 0254: the date read failed (a spent subrequest budget, a rate limit): say so, never "No report date yet".
    : !rc && !d.next && d.warnings?.includes("Upcoming date unavailable.") ? { headline: "Report date didn't load" } : {};
  return cardSvg({ symbol: sym, name: d.profile?.name ?? U[sym]?.n ?? delistedName(DELISTED, sym) ?? sym, when, session: d.justReported?.session ?? d.next?.session ?? "", ...contested, move: d.gone?.day ? null : d.expectedMove, beats: d.beatRate?.beats ?? null, total: d.beatRate?.total ?? null, inLine: d.beatRate?.inLine ?? 0, epsE: d.next?.epsBasis ? null : d.next?.epsE ?? null, cur: d.next?.currency, ...(d.next?.estBasis ? { estTag: estWord(d.next).trim() } : {}), ...(rc ?? {}) });
}

async function ogCard(sym: string, fmt: "svg" | "png", req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const fallback = siteCard;
  try {
    const day = iso(todayNY());
    const key = new Request(`https://cache.metaphases.internal/og-png-v15-${sym}-${day}`);
    // A card drawn while degraded is kept 30 s under its own key, so an unfurl burst renders it once, not per request.
    const shortKey = new Request(`https://cache.metaphases.internal/og-png-v15-${sym}-${day}-d`);
    if (fmt === "png") { const hit = (await caches.default.match(key)) ?? (await caches.default.match(shortKey)); if (hit) return hit; }
    const render = fmt === "png" ? await pngRenderer(ctx) : null;
    // 0043: a card drawn while the sheet's date or history failed to load is served briefly and never cached.
    const svgKey = new Request(`https://cache.metaphases.internal/${encodeURIComponent(`og:svg:v15:${sym}:${day}`)}`);
    const svgHit = await caches.default.match(svgKey);
    const { svg, degraded } = svgHit ? { svg: await svgHit.text(), degraded: false } : await cardFor(sym, env, ctx);
    const age = degraded ? SHEET_DEGRADED_TTL : 21600;
    if (!svgHit && !degraded) ctx.waitUntil(caches.default.put(svgKey, new Response(svg, { headers: { "Cache-Control": "public, max-age=21600" } })).catch(() => {}));
    if (fmt === "svg") return new Response(svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": `public, max-age=${age}` } });
    const png = await render!(svg);
    const res = new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": `public, max-age=${age}` } });
    ctx.waitUntil(caches.default.put(degraded ? shortKey : key, res.clone()).catch(() => {}));
    return res;
  } catch {
    return fallback();
  }
}

// ── /og/d/:day.(svg|png): 0009, the day share card (who reports, the five biggest, S&P 500 count) ──
async function dayOgCard(day: string, fmt: "svg" | "png", req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const fallback = siteCard;
  const today = iso(todayNY());
  if (!isRealDay(day) || !dayCardInRange(day, today)) return fallback();
  try {
    // Kept as long as the page's own meta (≤ 300 s), so the card's count never runs ahead of or behind the title's.
    const key = new Request(`https://cache.metaphases.internal/og-day-png-v1-${day}-${today}`);
    if (fmt === "png") { const hit = await caches.default.match(key); if (hit) return hit; }
    const render = fmt === "png" ? await pngRenderer(ctx) : null;
    const { evs } = await dayShareRows(day, env, ctx);
    const svg = dayCardSvg(dayCardData(dayLabel(day, today), closedDay(day), evs, today, (s) => U[s] as { n?: string; mc?: number; sp?: boolean } | undefined));
    if (fmt === "svg") return new Response(svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
    const res = new Response(await render!(svg), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" } });
    ctx.waitUntil(caches.default.put(key, res.clone()).catch(() => {}));
    return res;
  } catch {
    return fallback();
  }
}

/** 0020: the recap week's reported rows as `/api/calendar` last served them cleanly on this colo (`recapSnapshot`). */
const RECAP_SNAP = (from: string, to: string) => new Request(`https://cache.metaphases.internal/recap-week/v1/${from}/${to}`);
const RECAP_SNAP_TTL = 7200;
/** 0020: keep the recap week's copy when the page reads it (Fri–Sun, exactly Monday through today/Friday, a clean read).
 *  One cache write after the response, nothing for any other range; a failure only means the share card is the site card. */
export function keepRecapWeek(from: string, to: string, body: CalendarResponse, ctx: ExecutionContext) {
  const rows = recapSnapshot(body, from, to, iso(todayNY()));
  if (!rows) return;
  ctx.waitUntil(caches.default.put(RECAP_SNAP(from, to), new Response(JSON.stringify(rows), { headers: { "Cache-Control": `public, max-age=${RECAP_SNAP_TTL}`, "Content-Type": "application/json" } })).catch(() => {}));
}

// ── /og/story/*.png: 9:16 story cards for Instagram / WhatsApp stories ─────
async function storyCard(kind: string, req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const fallback = siteCard;
  try {
    const day = iso(todayNY());
    // 0254: the finished PNG first, then the fonts, then the card's data, so the render is never the call refused.
    const key = new Request(`https://cache.metaphases.internal/story-png-v8-${encodeURIComponent(kind)}-${day}`);
    const hit = await caches.default.match(key);
    if (hit) return hit;
    // Fonts before a card that reads data (a sheet, macro); after one whose SVG costs at most one cache read, so a recap
    // with no served copy answers the site card without spending 6–16 font calls (0254 review).
    const light = kind === "kids" || kind.startsWith("kids-recap:") || kind.startsWith("recap:");
    let render = light ? null : await pngRenderer(ctx);
    // 0249 revert: a full calendar() read here spent the invocation's 50 subrequests and the card came back 502
    // (live, 04:15 UTC 2027-01-01). The card claims nothing about this week; Today's card names it.
    const svg = await cached(`story:svg:v13:${kind}:${day}`, 21600, ctx, async () => {
      if (kind === "kids") return storyKidsSvg();
      const rc = kind.match(/^kids-recap:(\d+)\.(\d+)\.(\d+)\.(n|-?[\d.]+)\.(\d)$/);
      if (rc) {
        const x = parseRecapQuery(new URLSearchParams({ g: rc[1], r: rc[2], l: rc[3], lv: rc[5], ...(rc[4] === "n" ? {} : { p: rc[4] }) }));
        return storyKidsRecapSvg(x, LEVELS[x.lv].name);
      }
      // 0020: the week's recap, judged here from the week `/api/calendar` served the page (never from numbers in the URL).
      // One cache read, no upstream call (attempt 1 ran calendar() here and spent the 50 subrequests: 502). A colo that
      // hasn't served the week cleanly has no copy, so this throws and the card falls back to the site card.
      const rk = kind.match(/^recap:([A-Z.,\-]+|big):\d+$/);
      if (rk) {
        const { from, to } = recapWeek(day);
        const hit = await caches.default.match(RECAP_SNAP(from, to)).catch(() => undefined);
        const evs = hit ? await hit.json().catch(() => null) : null;
        if (!Array.isArray(evs)) throw new Error("recap: this colo has no served copy of the week");
        const info = { reit: (s: string) => isReit(s, U[s]?.sec), cur: (e: EarningsEvent) => e.ec ?? U[e.s]?.ec ?? "USD", mcap: (s: string) => U[s]?.mc ?? 0 };
        const syms = rk[1] === "big" ? biggestReported(evs, day, info.mcap) : rk[1].split(",");
        const rows = recapRows(evs, syms, day, info);
        // Her tickers are the ones Today showed as reported: a copy missing any of them (older, or partial) would draw a
        // shorter card, or "No reports this week", as fact. The site card instead.
        if (rk[1] !== "big" && rows.length < syms.length) throw new Error("recap: the copy lacks a company she shared");
        return storyRecapSvg({ mine: rk[1] !== "big", rows }, (s) => U[s]?.n ?? s);
      }
      const t = kind.match(/^t\/([A-Z.\-]{1,10})$/);
      if (t) {
        const sym = t[1];
        const d = (await (await ticker(sym, env, ctx)).json()) as TickerResponse;
        const name = d.profile?.name ?? U[sym]?.n ?? delistedName(DELISTED, sym) ?? sym;
        return storyTickerSvg({
          symbol: sym, name, does: whatTheyDo(name, d.profile?.industry, sym),
          // 0007: a projected date is "expected around", with no session glyph.
          // 0099: Nasdaq's day leading over the feed's projection is never drawn as settled.
          when: isDated(d.next) ? (d.next.feedDay ? `${fmtDay(d.next.date, { weekday: "short", month: "short", day: true })} (date not confirmed)` : d.next.projected && !d.next.nasdaq ? `expected around ${fmtDay(d.next.date, { weekday: "short", month: "short", day: true })} (not yet confirmed)` : `${whenPlain(d.next.date, shownSession(d.next), day)}${d.next.hs === "n" && shownSession(d.next) ? " (expected)" : ""}`) : d.next ? "date not confirmed yet" : "date not announced yet",
          // 0062: a session the two calendars contest is drawn as unknown.
          session: isDated(d.next) && ((d.next.projected && !d.next.nasdaq) || d.next.feedDay) ? "" : shownSession(d.next), epsE: d.next?.epsBasis ? null : d.next?.epsE ?? null, cur: d.next?.currency, ...(d.next?.estBasis ? { estTag: estWord(d.next).trim() } : {}), move: d.expectedMove, grade: d.compass.grade,
          beats: d.beatRate?.beats ?? null, total: d.beatRate?.total ?? null, inLine: d.beatRate?.inLine ?? 0, ...(reportedCard(d, day) ?? {}),
        });
      }
      const m = (await (await macro(env, ctx)).json()) as MacroResponse;
      if (kind === "mood" && m.mood) {
        const p = moodPlain(m.mood.score);
        return storyMoodSvg(m.mood.score, p.headline, p.line);
      }
      if (kind === "week") {
        const rank: Record<string, number> = { fomc: 5, cpi: 4, jobs: 3, pce: 2, gdp: 2 };
        const ev = m.events.filter((e) => e.date >= day && e.date <= addDays(day, 9)).sort((a, b) => (rank[b.key] ?? 0) - (rank[a.key] ?? 0))[0];
        if (ev) return storyMacroSvg(ev.name, whenPlain(ev.date, "", day).replace(" (time not confirmed yet)", ""), ev.blurb);
      }
      throw new Error("no story");
    });
    // 0020: the recap changes as the week's reports land, so browsers keep it 15 minutes, not 6 hours.
    render ??= await pngRenderer(ctx);
    const res = new Response(await render(svg, 1080), { headers: { "Content-Type": "image/png", "Cache-Control": `public, max-age=${kind.startsWith("recap:") ? 900 : 21600}` } });
    ctx.waitUntil(caches.default.put(key, res.clone()).catch(() => {}));
    return res;
  } catch {
    return fallback();
  }
}

// ── /api/health: one probe per upstream, so agents and the operator can see what's degraded ──
async function health(env: Env, ctx: ExecutionContext): Promise<Response> {
  const today = iso(todayNY());
  const probe = async (name: string, fn: () => Promise<unknown>) => {
    const t0 = Date.now();
    try { await fn(); return { name, ok: true, ms: Date.now() - t0 }; } catch (e) { return { name, ok: false, ms: Date.now() - t0, error: String(e).slice(0, 160) }; }
  };
  const bucket = Math.floor(Date.now() / 300000);
  // 0197: a symbol that rotates with the bucket, so one hot cached answer (AAPL) can't hide an outage. Still one read per 5 minutes.
  const nqSym = nasdaqProbeSymbol(Object.keys(U), bucket);
  const probed = await cached(`health:v2:${bucket}`, 300, ctx, () => Promise.all([
    probe("finnhub", () => getJson(`${FH}/quote?symbol=AAPL&token=${env.FINNHUB_API_KEY}`)),
    probe("fred", () => getJson(`https://api.stlouisfed.org/fred/release/dates?release_id=50&realtime_start=${today}&include_release_dates_with_no_data=true&limit=1&file_type=json&api_key=${env.FRED_API_KEY}`)),
    probe("yahoo", () => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=5d&interval=1d`, UA)),
    probe("nasdaq", () => nqCall(() => getJson(`https://api.nasdaq.com/api/company/${nqSym}/earnings-surprise`, UA, 4000), { bypass: true }).catch((e) => { throw new Error(`${nqSym}: ${readFailure(e)}`); })),
    // The path users actually hit: the full sheet (cached). Upstreams can be up while this fails (critique 2026-11-01 0700).
    probe("ticker", async () => { const d = await tickerData("AAPL", env, ctx); if (!d.profile && !d.quote) throw new Error("empty sheet"); }),
  ]));
  // 0197: what this isolate's own sheets saw in the last 30 minutes (not cached: it's live memory).
  const sheets = sheetReadsSource(SHEET_READS, Date.now());
  const sources: { name: string; ok: boolean; ms?: number; error?: string }[] = sheets ? [...probed, sheets] : probed;
  const ok = sources.every((x) => x.ok);
  // 0146: committed data files' age. A stale file is a warning for agents and the operator, not an outage, so it
  // doesn't change `ok` or the status code.
  return new Response(JSON.stringify({ ok, build: env.CF_VERSION?.id ?? "dev", deployedAt: env.CF_VERSION?.timestamp ?? null, universe: Object.keys(U).length, sources, nasdaqBreaker: breakerState(NQ_BREAKER), ...healthData(etfHoldings as { asOf?: string }, U, today, EST_BUNDLE), asOf: new Date().toISOString() }), {
    status: ok ? 200 : 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === BASE) return Response.redirect(`${url.origin}${BASE}/${url.search}`, 301);
    if (!url.pathname.startsWith(BASE + "/")) return env.ASSETS.fetch(req);
    const p = url.pathname.slice(BASE.length);
    try {
      if (p === "/api/calendar") return await calendar(url, env, ctx);
      if (p === "/api/macro") return await macro(env, ctx);
      if (p === "/api/health") return await health(env, ctx);
      if (p === "/api/xcheck/fill") return await xcheckFill(url, env, ctx);
      if (p.startsWith("/api/ai/")) { const r = await handleAi(p, req, env); if (r) return r; }
      if (p === "/api/ics") return await ics(url, env, ctx);
      if (p === "/api/quotes") return await quotes(url, env, ctx);
      if (p === "/api/kids/candles") return await kidsCandles(url, ctx);
      if (p === "/api/kids/why") return await kidsWhy(url, env, ctx);
      if (p === "/api/kids/support") return await handleSupport(req, env);
      if (p === "/api/kids/packs" || p.startsWith("/api/kids/packs/")) return kidsPacks(p);
      if (p === "/og/story/kids.png") return await storyCard("kids", req, env, ctx);
      // 0027: counts only; parseRecapQuery drops anything else, so nothing personal can be rendered.
      if (p === "/og/story/kids-recap.png") return await storyCard(`kids-recap:${recapImageKey(parseRecapQuery(url.searchParams))}`, req, env, ctx);
      // 0020: tickers only (parseRecapSymbols drops anything else); the hour keeps a Friday-evening share current.
      // Only companies we know: a list with any unknown ticker gets the site card (the image would drop it), not a fresh render.
      if (p === "/og/story/recap.png") { const asked = parseRecapSymbols(url.searchParams.get("s")), syms = asked.filter((s) => s in U); if (url.searchParams.has("s") && (!syms.length || syms.length < asked.length)) return siteCard(); return await storyCard(`recap:${syms.length ? syms.join(",") : "big"}:${Math.floor(Date.now() / 3_600_000)}`, req, env, ctx); }
      const story = p.match(/^\/og\/story\/(t\/[A-Za-z.\-]{1,10}|mood|week)\.png$/);
      if (story) return await storyCard(story[1].toUpperCase().replace(/^T\//, "t/").replace(/^MOOD$/, "mood").replace(/^WEEK$/, "week"), req, env, ctx);
      const ogDay = p.match(/^\/og\/d\/(\d{4}-\d{2}-\d{2})\.(svg|png)$/);
      if (ogDay) return await dayOgCard(ogDay[1], ogDay[2] as "svg" | "png", req, env, ctx);
      const og = p.match(/^\/og\/t\/([A-Za-z.\-]{1,10})\.(svg|png)$/);
      if (og) return await ogCard(og[1].toUpperCase(), og[2] as "svg" | "png", req, env, ctx);
      const m = p.match(/^\/api\/ticker\/([A-Za-z.\-]{1,10})$/);
      if (m) return await ticker(m[1].toUpperCase(), env, ctx);
      if (p.startsWith("/api/")) return json({ error: "Not found" }, 0);
      // The guide is a real static page (public/guide/index.html), readable without JS; the SPA shell must not catch it.
      if (p === "/guide" || p === "/guide/index.html") return Response.redirect(`${url.origin}${BASE}/guide/`, 301);
      if (p === "/guide/") return secureHtml(withInsights(await env.ASSETS.fetch(new Request(new URL(`${BASE}/guide/`, url), { method: "GET" })), p));
      // The Moon Club app page is a static parallax page too (public/app/index.html). No analytics: it's Moon Club's.
      if (p === "/app" || p === "/app/index.html") return Response.redirect(`${url.origin}${BASE}/app/`, 301);
      if (p === "/app/") return secureHtml(await env.ASSETS.fetch(new Request(new URL(`${BASE}/app/`, url), { method: "GET" })));
      const isPage = req.method === "GET" && !/\.[a-z0-9]{2,12}$/i.test(p);
      // 0036: every HTML response carries the CSP that blocks Cloudflare's edge-injected analytics beacon.
      if (isPage) return secureHtml(await page(req, env, ctx));
      return secureHtml(await env.ASSETS.fetch(req));
    } catch (e) {
      return new Response(JSON.stringify({ error: "We couldn't reach the market data service. Try again in a moment.", detail: String(e) }), { status: 502, headers: { "Content-Type": "application/json" } });
    }
  },
} satisfies ExportedHandler<Env>;
