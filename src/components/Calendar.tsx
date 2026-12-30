import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { track } from "../lib/insights";
import type { EarningsEvent, MacroEvent } from "../../shared/types";
import { EARLY_CLOSE, HOLIDAYS } from "../../shared/market";
import { useCalendar, useMacro, prefetchTicker } from "../lib/api";
import { TbaNote } from "./TbaNote";
import { checkingOf, failedDays as failedDaysOf, loadingOf } from "../lib/partial";
import { GONE_DAY_COPY, goneDaysOf, isGoneWarning } from "../../shared/feedHorizon";
import { seedDay } from "../../shared/estSnapshots";
import { NO_BAR_TITLE } from "../../shared/basisWords";
import { actCur, co, epsBasisDiffers, epsOf, estTagOf, heldVia, nameOf, popularity, resultOf, rowCur, SECTORS, sectorLabel, surprise, UNIVERSE } from "../lib/data";
import { revenueSkipped, revenueVerdict } from "../../shared/compare";
import { figuresPending, noResultYet } from "../../shared/pending";
import { IN_LINE_PCT, NOT_GRADED_WHY, resultChip } from "../../shared/reported";
import { eventProjected } from "../../shared/projected";
import { dateMark, disagreeWhy } from "../lib/dateMark";
import { sessionText } from "../lib/sessionText";
import { keepTime, TIME_FILTERS, timeFilterLabel, timeWords } from "../lib/timeFilter";
import { contestedDay, splitClosed, unconfirmedRow } from "../../shared/closedRows";
import { dayCount, dayCountLabel } from "../../shared/dayCount";
import { addDays, fmtDay, fmtLong, iso, MONTHS, MON3, monthWeeks, nowMinNY, parse, todayISO, weekOf, WEEKDAYS, isWeekend } from "../lib/dates";
import { currencyName, eps, epsIn, money, moneyIn, pct } from "../lib/format";
import { BASE, navigate, param, setParam, useLocation } from "../lib/router";
import { actions, useStore } from "../lib/store";
import { Icon, Notice, Phase, PHASE_LABEL, sessionLabel, share, Skeleton, Term, Tile } from "./bits";
import { WeekBrief } from "./WeekBrief";
import { AskWeekButton } from "./ai/mount";
import { briefWeek } from "../lib/brief";
import { useDialog } from "../lib/dialog";
import { HomeHero } from "./Hero";
import { LensNote } from "./Everyday";
import { isISODay, sharedDaySearch } from "../lib/deepLink";
import { MACRO_UNPUBLISHED, macroUnpublishedOn, macroUnpublishedRange } from "../../shared/macroGap";

const HOLIDAY = Object.fromEntries(HOLIDAYS.map((h) => [h.date, h.name]));
// 0040: the session is over and the feed has no figures yet. Never styled as upcoming, never tinted.
const pendingNow = (e: EarningsEvent) => figuresPending(e, todayISO(), nowMinNY());
const PENDING_WHY = "This report's expected time has passed, but our data feed has no figures for it yet. If the company has reported, they'll show here once the feed catches up; until then it isn't called a beat or a miss.";
// 0129: the figures' source couldn't be read on this load (the worker warns and the page asks again). Never "No figures yet".
// 0195: a quarter the company prints no figure for (Bitmine reports its year in one 10-K): nothing to show, nothing graded.
const NO_QUARTER_WHY = "The company doesn't print a figure for this quarter in its own filings, so there's no result to show or grade. The figure our data feed had isn't one the company published.";
const UNREAD_WHY = "This company's figures didn't load this time, so it isn't called a beat or a miss yet. They'll show here once they load; that says nothing about the company.";
const PER_CELL = 3;

/** 0005: arrow keys move between the month grid's day buttons (Up/Down a week on the 5-column grid, a row on
 *  the phone agenda), Home/End jump to the first and last day; at an edge focus stays put. */
function gridKeys(e: KeyboardEvent<HTMLDivElement>) {
  const from = e.target as HTMLElement;
  if (!from.classList?.contains("cell-day") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const days = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".cell-day")).filter((b) => b.offsetParent !== null);
  const i = days.indexOf(from);
  if (i < 0) return;
  const cols = getComputedStyle(e.currentTarget).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols };
  const j = e.key === "Home" ? 0 : e.key === "End" ? days.length - 1 : e.key in step ? i + step[e.key] : null;
  if (j == null) return;
  e.preventDefault();
  days[j]?.focus();
}

// An empty trading day means none of the companies we follow report, never
// that nobody does: Japan's megabanks and hundreds of small caps can (0051).
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const NONE_OURS = "None of the companies we follow";
// 0122: an empty cell on a day others report shows how many, and the day's drawer lists them; never "none".
function OthersChip({ n }: { n: number }) {
  return <span className="more more-others" data-testid="cell-others" title={`${n} ${n === 1 ? "company outside this filter reports" : "companies outside this filter report"}: tap the day to see ${n === 1 ? "it" : "them"}`}>+{n}<small>{n === 1 ? "other" : "others"}</small></span>;
}
// Only "Most popular" counts the others in a cell: a narrow filter (watchlist, sector…) would read "+140" every day.
function useCellOthers(dated: number, events: EarningsEvent[], all: EarningsEvent[], today: string, show: boolean) {
  const { prefs } = useStore();
  if (!show || dated > 0 || prefs.filter !== "popular" || prefs.sector || prefs.time) return 0;
  return dayCount(events, all, today).more.length;
}
function EmptyTag({ others = 0 }: { others?: number }) {
  const { prefs } = useStore();
  if (others > 0) return <OthersChip n={others} />;
  // Watchlist, holdings, S&P 500, mega caps or a sector: plenty of ours may report.
  if (!["popular", "everything"].includes(prefs.filter) || prefs.sector || prefs.time) return <span className="empty-tag">None with these filters</span>;
  return <span className="empty-tag empty-none"><Term k="follow">{NONE_OURS}</Term></span>;
}

export const FILTERS: { key: string; label: string; hint: string }[] = [
  { key: "popular", label: "Most popular", hint: "The ~630 companies investors watch most" },
  { key: "sp500", label: "S&P 500", hint: "Index members only" },
  { key: "mega", label: "Mega caps", hint: "Worth $200B or more" },
  { key: "everything", label: "Everything", hint: "Adds every $1B+ revenue reporter" },
  { key: "watch", label: "My watchlist", hint: "Just the names you star" },
  { key: "holdings", label: "My holdings", hint: "Direct + inside your funds (Compass)" },
];

export function nextTradingDay(from: string) {
  let d = from;
  const now = new Date();
  const ny = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  if (ny.getHours() >= 16) d = addDays(d, 1);
  while (isWeekend(d) || HOLIDAY[d]) d = addDays(d, 1);
  return d;
}

// 0109: the word for what the filter shows, in "10 popular · 19 in all".
function filterKind(filter: string, sector: string): string {
  if (sector) return "shown";
  return ({ sp500: "S&P 500", mega: "mega-cap", watch: "watched", holdings: "held", everything: "" } as Record<string, string>)[filter] ?? "popular";
}

/** 0109: the day's rows the filter hides, so every row the calendar has for a day can be reached from it. */
function MoreReporting({ more }: { more: EarningsEvent[] }) {
  if (!more.length) return null;
  const untracked = more.filter((e) => !e.t).length;
  return (
    <details className="more-rows" data-testid="more-reporting">
      <summary>+{more.length} more reporting</summary>
      <p className="muted small sess-note">
        {more.length === 1 ? "This one isn't" : "These aren't"} in the filter you're using.
        {untracked > 0 && <> {untracked === more.length ? (untracked === 1 ? "It isn't" : "They aren't") : `${untracked} of them aren't`} among the <Term k="follow">companies we follow</Term>, so {untracked === 1 ? "it has" : "they have"} no setup or quality grades.</>}
      </p>
      {groupBySession(more).map((g) => (
        <section key={g.h} className="sess">
          <h3 className="sess-head"><Phase h={g.h} size={14} /> {sessionLabel(g.h, false)} <span className="muted">· {g.list.length}</span></h3>
          {g.list.map((e) => <EventRow key={e.s} e={e} />)}
        </section>
      ))}
    </details>
  );
}

export function useFiltered(events: EarningsEvent[]) {
  const { prefs, watch, holdings } = useStore();
  return useMemo(() => {
    const watchSet = new Set(watch.map((w) => w.s));
    const direct = new Set(holdings.map((h) => h.s));
    const keep = (e: EarningsEvent) => {
      const c = UNIVERSE[e.s];
      if (prefs.sector && c?.sec !== prefs.sector) return false;
      if (!keepTime(prefs.time, e.h)) return false;
      switch (prefs.filter) {
        case "sp500": return !!c?.sp;
        case "mega": return (c?.mc ?? 0) >= 200000;
        case "everything": return true;
        case "watch": return watchSet.has(e.s);
        case "holdings": return direct.has(e.s) || heldVia(e.s, holdings).length > 0;
        default: return e.t === 1;
      }
    };
    const rank = (e: EarningsEvent) => (watchSet.has(e.s) ? 1e8 : 0) + (direct.has(e.s) ? 2e8 : 0) + popularity(e);
    return events.filter(keep).sort((a, b) => rank(b) - rank(a));
  }, [events, prefs.filter, prefs.sector, prefs.time, watch, holdings]);
}

function TileButton({ e, size = 44 }: { e: EarningsEvent; size?: number }) {
  const { watch } = useStore();
  const r = resultOf(e);
  const tone = toneOf(e);
  const word = tone === "inline" ? "in line" : r;
  const starred = watch.some((w) => w.s === e.s);
  const proj = !r && eventProjected(e, todayISO());
  const due = !r && pendingNow(e);
  return (
    <button
      className={`tbtn ${tone ? `res-${tone}` : ""}${proj ? " tbtn-projected" : ""}`}
      onClick={(ev) => { ev.stopPropagation(); setParam("t", e.s); }}
      onMouseEnter={() => prefetchTicker(e.s)}
      title={`${nameOf(e.s)} (${e.s}) · ${e.h ? sessionText(e.h, e.hs) : timeWords(e).replace(/^t/, "T")}${e.eE != null ? ` · ${estTagOf(e.s) ? `${estTagOf(e.s)} ` : ""}est. ${epsIn(e.eE, rowCur(e))}${e.ez ? ` (consensus as of ${seedDay(e.ez)}, not live)` : ""}` : ""}${word ? ` · ${word.toUpperCase()}` : ""}${e.np ? " · no quarterly figure" : due ? " · figures pending" : e.fu ? " · figures didn't load" : proj ? " · date not confirmed" : ""}`}
      aria-label={`${nameOf(e.s) === e.s ? e.s : `${nameOf(e.s)}, ${e.s}`}, ${timeWords(e)}, ${word ? word : e.np ? "no quarterly figure" : due ? "figures pending" : e.fu ? "figures didn't load" : proj ? "date not confirmed" : "upcoming"}${starred ? ", on your watchlist" : ""}`}
    >
      <Tile s={e.s} size={size} />
      <span className="tbtn-phase"><Phase h={e.h} size={11} projected={proj} decorative /></span>
      {starred && <span className="tbtn-star" />}
    </button>
  );
}

function DayCell({ day, events, all = events, inMonth, today, next, macro, onOpen, unknown, still = false }: { day: string; events: EarningsEvent[]; all?: EarningsEvent[]; inMonth: boolean; today: string; next: string; macro: MacroEvent[]; onOpen: () => void; unknown?: "loading" | "failed"; still?: boolean }) {
  const d = parse(day);
  const holiday = HOLIDAY[day];
  const isNext = day === next;
  const past = day < today;
  const reported = events.filter((e) => e.eA != null).length;
  // 0064: a row projected onto a holiday isn't reporting that day, so it isn't counted.
  const dated = splitClosed(events, todayISO()).dated.length;
  // 0067: a holiday cell holding the feed's projections says so, to the eye and to a screen reader.
  const unconfirmedN = holiday ? events.length - dated : 0;
  // 0122: the same "N other companies do" count the day's drawer gives.
  // Same rule as the drawer: no dated row in the filter (unconfirmed tiles don't count), but others report.
  const others = useCellOthers(dated, events, all, today, inMonth && !holiday && !unknown);
  // 0005: what a screen reader hears after the visible date on the day's button.
  const said = unconfirmedN > 0 ? `market closed for ${holiday}. ${unconfirmedN} report date${unconfirmedN === 1 ? "" : "s"} not confirmed inside`
    : holiday ? `market closed for ${holiday}`
    : dated > 0 ? `${dated} reporting`
    : others > 0 ? `none with this filter, ${others} other ${others === 1 ? "company reports" : "companies report"}` : undefined;
  const open = events.length > 0 || others > 0;
  // 0005: the cell isn't a button wrapped around the tile buttons (nested-interactive); the date is the
  // day's own button. A click anywhere else in the cell still opens it for mouse and touch.
  return (
    <div className={`cell ${inMonth ? "" : "out"} ${isNext ? "next" : ""} ${past ? "past" : ""} ${holiday ? "holiday" : ""} ${open ? "open" : ""}`} onClick={open ? (e) => { e.currentTarget.querySelector<HTMLElement>(".cell-day")?.focus({ preventScroll: true }); onOpen(); } : undefined}>
      <div className="cell-head">
        <button type="button" className="cell-day" data-day={day} tabIndex={open ? 0 : -1} aria-disabled={open ? undefined : true} onClick={(e) => { e.stopPropagation(); if (open) onOpen(); }}>
          {isNext ? (
            <span className="next-badge"><i />{MON3[d.getMonth()]} {String(d.getDate()).padStart(2, "0")} · {day === today ? "Today" : "Next trading day"}</span>
          ) : (
            <span className="cell-date"><span className="cell-wd">{WEEKDAYS[(d.getDay() + 6) % 7]} · </span>{MON3[d.getMonth()]} <b>{String(d.getDate()).padStart(2, "0")}</b></span>
          )}
          {said && <span className="sr-only">: {said}</span>}
        </button>
        {dated > 0 && !isNext && <span className="cell-count">{String(dated).padStart(2, "0")}</span>}
      </div>
      {macro.length > 0 && (
        <div className="cell-macro">{macro.map((m) => <span key={m.key} className={`mtag kind-${m.kind}`} title={m.blurb}>{m.name}</span>)}</div>
      )}
      {holiday ? (
        <>
          <span className="empty-tag">Market closed · {holiday}</span>
          {unconfirmedN > 0 && <span className="cell-unconfirmed" data-testid="cell-unconfirmed" aria-hidden="true"><Phase h="" size={10} projected /> {unconfirmedN} unconfirmed</span>}
        </>
      ) : events.length === 0 ? (
        !inMonth ? null
          : unknown === "failed" ? <span className="empty-tag unknown-tag">Didn't load</span>
          // 0198: one day of a loaded month the feed refused, with a re-read coming: it says so, never "none".
          : unknown === "loading" ? (still ? <span className="empty-tag unknown-tag" data-testid="day-loading">Loading…</span> : null)
          : <EmptyTag others={others} />
      ) : (
        <div className="cell-tiles">
          {events.slice(0, PER_CELL).map((e) => <TileButton key={e.s} e={e} />)}
          {events.length > PER_CELL && <span className="more">+{events.length - PER_CELL}</span>}
          {others > 0 && <OthersChip n={others} />}
        </div>
      )}
      {EARLY_CLOSE[day] && <span className="early">{EARLY_CLOSE[day]}</span>}
      {past && reported > 0 && <ResultStrip events={events} />}
    </div>
  );
}

/** 0142: the colour a row's result gets: a surprise that rounds to 0% is in line, never green or red. */
const toneOf = (e: EarningsEvent) => { const r = resultOf(e); return r ? chipOf(e, r).tone : null; };
/** 0165: the chip for the pair the row prints, so equal cents ($0.30 against $0.298) read in line. */
const chipOf = (e: EarningsEvent, r: NonNullable<ReturnType<typeof resultOf>>) => { const j = epsOf(e); return resultChip(r, j.pct, j.act ?? e.eA, j.est); };

function ResultStrip({ events }: { events: EarningsEvent[] }) {
  const rs = events.map(resultOf).filter(Boolean);
  if (!rs.length) return null;
  const n = (k: string) => rs.filter((r) => r === k).length;
  return (
    <span className="rstrip" title={`${n("beat")} beat · ${n("mixed")} mixed · ${n("miss")} miss`}>
      <i className="res-beat" style={{ flex: n("beat") }} /><i className="res-mixed" style={{ flex: n("mixed") }} /><i className="res-miss" style={{ flex: n("miss") }} />
    </span>
  );
}

/** Rows for the week + day views and the day drawer. */
export function EventRow({ e, showDate }: { e: EarningsEvent; showDate?: boolean }) {
  const r = resultOf(e);
  const s = surprise(e);
  const c = co(e.s);
  const cur = rowCur(e);
  const mark = dateMark(e, todayISO());
  return (
    <button className="erow" onClick={() => setParam("t", e.s)} onMouseEnter={() => prefetchTicker(e.s)}>
      <Tile s={e.s} size={34} />
      <span className="erow-id">
        <b>{e.s}</b>
        <span className="muted">{nameOf(e.s)}</span>
        {mark?.kind === "differs" && <span className="erow-x" title="Our data feed and Nasdaq's calendar disagree on this report's date or time. Treat it as unconfirmed until we find the company's own announcement.">{mark.label}</span>}
        {(mark?.kind === "projected" || mark?.kind === "closed") && <span className="erow-proj" data-testid="erow-proj" title="Date not yet confirmed by the company: this is our data feed's projection, and it can move.">Projected date</span>}
        {!mark && e.hs === "n" && e.h && e.eA == null && !pendingNow(e) && <span className="erow-proj" data-testid="erow-expected" title="Our data feed left the time blank; this one is from Nasdaq's calendar. We haven't found a company announcement yet.">Time expected</span>}
        {!mark && e.hs === "h" && e.h && e.eA == null && !pendingNow(e) && <span className="erow-proj" data-testid="erow-usual" title="We haven't found a time from the company yet. This is when its recent results came out, going by its own filings.">Usual time</span>}
        {mark?.kind === "overdue" && <span className="erow-proj" data-testid="erow-overdue" title={e.pf ? "Our data feed listed results for this day, but the company's own report history has no report then, so we don't show them. It isn't counted as reporting." : "Our data feed expected a report this day, but no results came out then. It isn't counted as reporting."}>No report that day</span>}
      </span>
      {showDate && <span className="eyebrow">{fmtLong(e.d).split(",")[0]}</span>}
      {(() => { const j = e.eA != null ? epsOf(e) : null; return j?.via ? <span className="erow-num" title="The data feed's estimate is on another basis from the actual (e.g. net income vs FFO), so this is Nasdaq's forecast on the actual's basis."><span className="eyebrow">Nasdaq est</span>{epsIn(j.est, cur)}</span> : (() => { const tag = e.eE != null ? estTagOf(e.s) : null; return tag ? <span className="erow-num" data-testid="erow-est-basis" title={`This estimate is on ${tag} earnings a share. ${nameOf(e.s)} headlines a different (${tag === "GAAP" ? "adjusted" : "GAAP"}) figure, so its headline number won't line up with this estimate.`}><span className="eyebrow">{tag} est</span>{epsIn(e.eE, cur)}</span> : <span className="erow-num" {...(e.eA != null && e.eE == null ? { "data-testid": "erow-nobar", title: NO_BAR_TITLE } : e.ez && e.eE != null ? { "data-testid": "erow-est-seed", title: `Consensus as of ${seedDay(e.ez)}, a figure we recorded then, not a live read.` } : {})}><span className="eyebrow">{e.ez && e.eE != null ? `EPS est (${seedDay(e.ez)})` : "EPS est"}</span>{epsIn(e.eE, cur)}</span>; })(); })()}
      {(() => { const j = e.eA != null ? epsOf(e) : null; return j?.act != null
        // 0058: judged on Nasdaq's pair, so show that pair; the company's own figure is in the title.
        ? <span className="erow-num" data-testid="nq-actual" title={`Our data feed's figure is ${epsIn(e.eA, cur)}. This is Nasdaq's figure on the same basis as the estimate, and the result is judged on that pair.`}><span className="eyebrow">Nasdaq actual</span>{epsIn(j.act, cur)}</span>
        : <span className="erow-num" data-testid="erow-actual"><span className="eyebrow">{e.eA != null ? "Actual" : "Rev est"}</span>{e.eA != null ? <span style={e.ac ? { whiteSpace: "nowrap" } : undefined}>{epsIn(e.eA, actCur(e))}</span> : moneyIn(e.rE, cur)}
          {/* 0162: the release prints another figure (Costco $5.66); the graded one excludes one-time items. */}
          {e.eA != null && e.pA != null && <small className="erow-printed" data-testid="erow-printed" title={`${nameOf(e.s)}'s release says ${epsIn(e.pA, actCur(e))} a share. ${epsIn(e.eA, actCur(e))} leaves out one-time items the release names, the basis the estimate is set on, so that's the figure judged.`}>release {epsIn(e.pA, actCur(e))}</small>}</span>; })()}
      <span className="erow-res">
        {r ? <>{(() => { const ch = chipOf(e, r); if (ch.tone !== "inline") return <span className={`chip res-${r}`}>{ch.text}</span>; const rv = revenueVerdict(e, cur); return <><span className="chip chip-inline" data-testid="res-inline" title={`${s == null || Math.abs(s) >= IN_LINE_PCT ? "The EPS and the estimate round to the same cents" : `EPS ${pct(s, 2)} against the estimate: within half a percent`}, so we call it in line, not a beat or a miss.${rv === "beat" ? " Revenue came in above its forecast." : rv === "miss" ? " Revenue came in below its forecast." : ""}`}>{ch.text}</span>{(rv === "beat" || rv === "miss") && <span className="eps-only" data-testid="inline-rev">Revenue {rv === "beat" ? "above" : "below"} forecast</span>}</>; })()}{(() => { const rv = revenueVerdict(e, cur); return revenueSkipped(rv) && <span className="eps-only" title={rv === "revised" ? "Judged on EPS only: the revenue estimate was revised after the report, so we can't tell if it was a miss." : "Judged on EPS only: the reported revenue isn't counted the same way as the forecast."}>EPS only</span>; })()}</> : e.eA != null && epsOf(e).fx ? <span className="chip chip-nores" data-testid="eps-currency" title={`The actual is in ${currencyName(actCur(e))} and the estimate in ${currencyName(cur)}, so it isn't called a beat or a miss.`}>Other currency</span> : e.eA != null && epsBasisDiffers(e) ? <span className="chip chip-nores" data-testid="eps-basis" title="EPS basis differs from the estimate (e.g. FFO vs net income), so it isn't called a beat or a miss.">Basis differs</span> : e.eA != null && epsOf(e).pending ? <span className="chip chip-nores" data-testid="eps-pending" title={NOT_GRADED_WHY}>Not graded yet</span> : e.np ? <span className="chip chip-nores" data-testid="no-quarter-figure" title={NO_QUARTER_WHY}>No quarterly figure</span> : e.fu ? <span className="chip chip-nores" data-testid="figures-unread" title={UNREAD_WHY}>Figures didn't load</span> : pendingNow(e) ? <span className="chip chip-nores" data-testid="figures-pending" title={PENDING_WHY}>Figures pending</span> : !unconfirmedRow(e, todayISO()) && noResultYet(e, todayISO()) ? <span className="chip chip-nores" title="The data feed expected a report this day but has no figures for it yet. If the company has reported, they'll show here once the feed catches up.">No figures yet</span> : c?.sec ? <span className="chip chip-sec" data-testid="sec-chip" title={c.sec}>{sectorLabel(c.sec)}</span> : <span className="chip">{unconfirmedRow(e, todayISO()) ? "Unconfirmed" : PHASE_LABEL[e.h]}</span>}
      </span>
    </button>
  );
}

function groupBySession(evs: EarningsEvent[]) {
  const order: EarningsEvent["h"][] = ["bmo", "dmh", "amc", ""];
  const { dated } = splitClosed(evs, todayISO());
  return order.map((h) => ({ h, list: dated.filter((e) => e.h === h) })).filter((g) => g.list.length);
}

// 0064: rows our feed projects onto a market holiday. Never counted as reporting, never under a session.
// 0072: so are past projections no report came out on (`od`).
function UnconfirmedGroup({ events, compact }: { events: EarningsEvent[]; compact?: boolean }) {
  const { unconfirmed } = splitClosed(events, todayISO());
  if (!unconfirmed.length) return null;
  const holiday = unconfirmed.find((e) => e.c)?.c;
  // 0078: a feed day Nasdaq lists elsewhere, now that it has come; the row's own mark names Nasdaq's day.
  const isContested = (e: EarningsEvent) => !e.c && !e.od && contestedDay(e, todayISO());
  // 0080: rows whose feed figures the company's history doesn't have (`pf`) get their own line.
  const closedN = unconfirmed.filter((e) => e.c).length, contestedN = unconfirmed.filter(isContested).length;
  const phantomN = unconfirmed.filter((e) => !e.c && !isContested(e) && e.pf).length, passedN = unconfirmed.length - closedN - contestedN - phantomN;
  const why = (e: EarningsEvent) => e.c ? `our data feed projects ${e.c}, when markets are closed` : isContested(e) ? `our data feed says this day, but Nasdaq's calendar lists ${fmtDay(e.xd!)} and we haven't found a company announcement` : e.pf ? "our data feed listed results this day, but the company's report history has none then" : "our data feed expected a report this day, but none came out";
  if (compact) return (
    <div className="wsess" data-testid="unconfirmed-group">
      <span className="eyebrow sess-mini"><Phase h="" size={10} projected /> Date not confirmed</span>
      {unconfirmed.slice(0, 14).map((e) => (
        <button key={e.s} className="wrow wrow-projected" title={`${nameOf(e.s)}: ${why(e)}; date not confirmed`} onClick={() => setParam("t", e.s)} onMouseEnter={() => prefetchTicker(e.s)}>
          <Tile s={e.s} size={24} /><b>{e.s}</b><span className="muted">{epsIn(e.eE, rowCur(e))}{e.eE != null && estTagOf(e.s) && <small className="est-tag"> {estTagOf(e.s)}</small>}</span>
        </button>
      ))}
      {unconfirmed.length > 14 && <span className="muted small">+{unconfirmed.length - 14} more</span>}
    </div>
  );
  return (
    <section className="sess" data-testid="unconfirmed-group">
      <h3 className="sess-head"><Phase h="" size={14} projected /> <Term k="unconfirmed">Date not confirmed</Term> <span className="muted">· {unconfirmed.length}</span></h3>
      {closedN > 0 && <p className="muted small sess-note">Our data feed projects {closedN === 1 ? "this report" : "these reports"} on {holiday}, when markets are closed, so {closedN === 1 ? "it's" : "they're"} likely not the real date. The real date is probably a nearby trading day.</p>}
      {contestedN > 0 && <p className="muted small sess-note" data-testid="contested-note">Our data feed put {contestedN === 1 ? "this report" : "these reports"} on this day, but Nasdaq's calendar lists another day (shown on {contestedN === 1 ? "the row" : "each row"}) and we haven't found a company announcement, so {contestedN === 1 ? "it isn't" : "they aren't"} counted as reporting.</p>}
      {passedN > 0 && <p className="muted small sess-note" data-testid="overdue-note">Our data feed expected {passedN === 1 ? "this report" : "these reports"} on this day, but no results came out then, so {passedN === 1 ? "it isn't" : "they aren't"} counted as reporting. Check the company's own announcements for the real date.</p>}
      {phantomN > 0 && <p className="muted small sess-note" data-testid="phantom-note">Our data feed listed results for {phantomN === 1 ? "this company" : "these companies"} on this day, but {phantomN === 1 ? "its" : "their"} own report history has no report then, so we don't show those figures or count {phantomN === 1 ? "it" : "them"} as reporting. Check the company's own announcements for the real date.</p>}
      {unconfirmed.map((e) => <EventRow key={e.s} e={e} />)}
    </section>
  );
}

// The drawer has its own shareable URL (?day=), so an empty day there gets the same
// guidance as the grid, never a blank under "0 reporting" (0051, 0026).
type DrawerUnknown = "loading" | "failed" | "outside" | "gone";
function drawerEmpty(day: string, unknown: DrawerUnknown | undefined, narrowed: boolean, unconfirmed = false, contested = false, more = 0, kind = "popular") {
  const holiday = HOLIDAY[day];
  const dow = parse(day).getDay();
  if (holiday) return { eyebrow: "Market closed", body: unconfirmed ? <>Market closed · {holiday}. The exchanges are shut, so the dates below aren't confirmed.</> : <>Market closed · {holiday}. No companies report while the exchanges are shut.</> };
  if (dow === 0 || dow === 6) return { eyebrow: "Market closed", body: <>Market closed · weekend. Companies report on trading days.</> };
  if (unknown === "loading") return { eyebrow: "Loading", body: <>Charting the phases…</> };
  // A shared ?day= outside the range on screen: we haven't read it, so we don't claim anything.
  if (unknown === "outside") return { eyebrow: "Not on screen", body: <>This day isn't in the range on screen. Open the day view to see who reports.</> };
  if (unknown === "failed") return { eyebrow: "Didn't load", body: <>This day's earnings didn't load, so we can't say who reports. Try again in a moment.</> };
  // 0118: a past day the feed has dropped can't be retried; never "none".
  if (unknown === "gone") return { eyebrow: "Not in our feed", body: <>{GONE_DAY_COPY}</> };
  // 0072: only rows that never happened here, so nothing is said to report, and nothing contradicts them.
  if (unconfirmed) return { eyebrow: "None confirmed", body: contested
    // 0078: rows Nasdaq lists on another day: they may still come, just not (we know) today.
    ? <>No report we follow is confirmed for {WEEKDAY_LONG[dow]}. Our data feed put the ones below here, but their dates are disputed.</>
    : <>No report we follow is confirmed for {WEEKDAY_LONG[dow]}. The ones below were expected but didn't come out that day.</> };
  // 0109: rows the filter hides are listed under "+N more reporting", so say so rather than "may".
  const others = more ? <> {more === 1 ? "One other company does" : `${more} other companies do`}: see “more reporting” below.</> : null;
  if (narrowed) return { eyebrow: more ? `0 ${kind} · ${more} in all` : "None with these filters", body: <>None with these filters report on {WEEKDAY_LONG[dow]}.{others ?? <> Try <b>Everything</b>.</>}</> };
  return { eyebrow: more ? `0 ${kind} · ${more} in all` : "None we follow", body: <><Term k="follow">{NONE_OURS}</Term> report on {WEEKDAY_LONG[dow]}.{others ?? <> Smaller companies, and some listed only overseas, may.</>}</> };
}

export function DayDrawer({ day, events, all = events, macro, unpublished = false, onClose, unknown, checking = false }: { day: string; events: EarningsEvent[]; all?: EarningsEvent[]; macro: MacroEvent[]; unpublished?: boolean; onClose: () => void; unknown?: DrawerUnknown; checking?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, onClose);
  const { prefs } = useStore();
  const openDayView = () => { onClose(); actions.setPref("view", "day"); setParam("d", day); };
  // 0064: holiday rows aren't reporting that day, so a holiday with only those still reads "Market closed".
  const dated = splitClosed(events, todayISO()).dated;
  const count = dayCount(events, all, todayISO());
  // 0009: the day's own share link (/d/YYYY-MM-DD) unfurls with the day's card: who reports, the five biggest.
  const [copied, setCopied] = useState(false);
  const shareDay = () => share(`Earnings on ${fmtLong(day)} · Metaphases`, `Who reports on ${fmtLong(day)}`, `${location.origin}${BASE}/d/${day}`, () => { setCopied(true); setTimeout(() => setCopied(false), 1800); });
  const empty = dated.length ? null : drawerEmpty(day, unknown, !["popular", "everything"].includes(prefs.filter) || !!prefs.sector || !!prefs.time, events.length > 0, events.some((e) => !e.c && !e.od && contestedDay(e, todayISO())), count.more.length, filterKind(prefs.filter, prefs.sector || prefs.time));
  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="drawer day-drawer" ref={ref} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Earnings on ${fmtLong(day)}`}>
        <header className="drawer-head">
          <div>
            <span className="eyebrow" data-testid="day-count">{empty ? empty.eyebrow : dayCountLabel(count.shown, count.total, filterKind(prefs.filter, prefs.sector || prefs.time))}</span>
            <h2>{fmtLong(day)}</h2>
          </div>
          <div className="drawer-actions">
            <button className="cta cta-secondary sm" onClick={openDayView}>Open day view</button>
            <button className="icon-btn" onClick={shareDay} aria-label="Share this day" title="Share this day"><Icon name="share" /></button>
            <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
        </header>
        {copied && <div className="toast" role="status">Link copied — it unfurls with who reports that day.</div>}
        {/* 0065: a shared ?day= link skips the picker; the drawer covers the page, so its lens line lives here. */}
        <LensNote />
        {macro.map((m) => <Notice key={m.key}><b>{m.name}.</b> {m.blurb}</Notice>)}
        {unpublished && <p className="macro-unpub" data-testid="macro-unpub">{MACRO_UNPUBLISHED}</p>}
        {(() => {
          const n = events.filter((e) => e.x === "differs").length;
          // 0099: rows placed here on Nasdaq's word (`xf`) are marked "Feed projects …" instead.
          const f = events.filter((e) => e.x === "differs" && e.xf).length;
          return n > 0 && <Notice><Term k="xcheck">{n === 1 ? "One date here isn't confirmed" : `${n} dates here aren't confirmed`}</Term>: {disagreeWhy(n, f)} Our feed and Nasdaq disagree, so check the company's own announcement.</Notice>;
        })()}
        {(() => {
          // 0007: dates the company hasn't announced (Nasdaq disagreements have their own note above).
          const n = dated.filter((e) => e.x !== "differs" && e.eA == null && eventProjected(e, todayISO())).length;
          return n > 0 && <Notice><Term k="unconfirmed">{n === 1 ? "One date here is projected" : n === dated.length ? "These dates are projected" : `${n} dates here are projected`}</Term>: we haven't found {n === 1 ? "the company's announcement" : "the companies' announcements"} yet, so {n === 1 ? "it" : "they"} can move. Marked “Projected date” below.</Notice>;
        })()}
        {empty && <p className="empty-big drawer-empty">{empty.body}</p>}
        {groupBySession(events).map((g) => (
          <section key={g.h} className="sess">
            <h3 className="sess-head"><Phase h={g.h} size={14} /> {sessionLabel(g.h, checking)} <span className="muted">· {g.list.length}</span></h3>
            {!g.h && !checking && <TbaNote n={g.list.filter((e) => !e.hu).length} />}
            {g.list.map((e) => <EventRow key={e.s} e={e} />)}
          </section>
        ))}
        <UnconfirmedGroup events={events} />
        <MoreReporting more={count.more} />
      </aside>
    </div>
  );
}

function FilterMenu({ counts, failed }: { counts: Record<string, number>; failed?: boolean }) {
  const none = failed ? "—" : "…";
  const { prefs } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f);
  }, []);
  const cur = FILTERS.find((f) => f.key === prefs.filter) ?? FILTERS[0];
  return (
    <div className="menu" ref={ref}>
      <button className="btn btn-box menu-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="menu-btn-text">{cur.label}{prefs.sector ? ` · ${prefs.sector}` : ""}{prefs.time ? ` · ${timeFilterLabel(prefs.time)}` : ""} · {counts[cur.key] ?? none}</span> <Icon name="down" size={12} />
      </button>
      {open && (
        <div className="menu-pop">
          {FILTERS.map((f) => (
            <button key={f.key} className={`menu-item ${f.key === prefs.filter ? "on" : ""}`} onClick={() => { actions.setPref("filter", f.key); setOpen(false); }}>
              <span><b>{f.label}</b><span className="muted small">{f.hint}</span></span>
              <span className="eyebrow">{counts[f.key] ?? none}</span>
            </button>
          ))}
          <div className="menu-sep"><span className="eyebrow">Time of day</span></div>
          <div className="menu-chips" data-testid="time-chips">
            {TIME_FILTERS.map((t) => <button key={t.key || "any"} className={`chip ${prefs.time === t.key ? "on" : ""}`} aria-pressed={prefs.time === t.key} onClick={() => actions.setPref("time", t.key)}>{t.key && <><Phase h={t.key === "tba" ? "" : t.key} size={11} />{" "}</>}{t.label}</button>)}
          </div>
          <div className="menu-sep"><span className="eyebrow">Sector</span></div>
          <div className="menu-chips">
            <button className={`chip ${!prefs.sector ? "on" : ""}`} onClick={() => actions.setPref("sector", "")}>All</button>
            {SECTORS.map((s) => <button key={s} className={`chip ${prefs.sector === s ? "on" : ""}`} onClick={() => actions.setPref("sector", s)}>{s}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}

/** The days a view reads for an anchor: the month's grid (Mon–Fri weeks), or the anchor's Mon–Fri week. */
function viewRange(anchor: string, view: "month" | "week" | "day"): [string, string] {
  const a = parse(anchor);
  const weeks = view === "month" ? monthWeeks(a.getFullYear(), a.getMonth()) : [weekOf(anchor)];
  return [weeks[0][0], weeks[weeks.length - 1][4]];
}

export function CalendarPage({ onSearch }: { onSearch: () => void }) {
  useLocation();
  const { prefs } = useStore();
  const today = todayISO();
  // 0130: a shared ?day= link moves the calendar to that day first (once, before the range is read), so a
  // day the recipient's view wouldn't read opens with its rows instead of "Not on screen".
  useState(() => { const s = sharedDaySearch(location.search, (d) => viewRange(d, prefs.view), nextTradingDay(today)); if (s) history.replaceState(history.state, "", location.pathname + s + location.hash); });
  const anchor = param("d") ?? nextTradingDay(today);
  const a = parse(anchor);
  const view = prefs.view;
  // Box Office: which way people read the calendar (month, week or one day, phase by phase).
  useEffect(() => { track("calendar_view", { view }); }, [view]);
  const weeks = useMemo(() => (view === "month" ? monthWeeks(a.getFullYear(), a.getMonth()) : [weekOf(anchor)]), [anchor, view]);
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][4];
  const { data, loading, error, retry, retrying } = useCalendar(view === "month" ? from : addDays(weekOf(anchor)[0], 0), view === "month" ? to : weekOf(anchor)[4], true);
  const macro = useMacro();
  const all = data?.events ?? [];
  const filtered = useFiltered(all);
  const store = useStore();
  const [openDay, setOpenDay] = useState<string | null>(() => { const d = param("day"); return isISODay(d) ? d : null; });
  const next = nextTradingDay(today);
  const bWeek = useMemo(() => briefWeek(weeks, anchor), [weeks, anchor]);

  const inMonth = (d: string) => parse(d).getMonth() === a.getMonth();
  // 0109: the day view's sentence counts that day, not the week it loaded.
  const inView = (e: EarningsEvent) => (view === "month" ? inMonth(e.d) : view === "day" ? e.d === anchor : true);
  const monthEvents = filtered.filter(inView);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    if (!data) return c; // unknown, not zero: a failed load must never read "· 0" (0026)
    // 0072/0064: a row that isn't a dated report (holiday projection, passed unreported) isn't counted.
    // 0008: the counts follow the time-of-day filter, so "Time TBA · 26" counts the time-unknown reports.
    const scoped = (view === "month" ? all.filter((e) => inMonth(e.d)) : all).filter((e) => !unconfirmedRow(e, today) && keepTime(prefs.time, e.h));
    const watchSet = new Set(store.watch.map((w) => w.s));
    const direct = new Set(store.holdings.map((h) => h.s));
    c.popular = scoped.filter((e) => e.t).length;
    c.sp500 = scoped.filter((e) => UNIVERSE[e.s]?.sp).length;
    c.mega = scoped.filter((e) => (UNIVERSE[e.s]?.mc ?? 0) >= 200000).length;
    c.everything = scoped.length;
    c.watch = scoped.filter((e) => watchSet.has(e.s)).length;
    c.holdings = scoped.filter((e) => direct.has(e.s) || heldVia(e.s, store.holdings).length).length;
    return c;
  }, [data, all, store.watch, store.holdings, view, anchor, prefs.time]);

  // A day that didn't load is unknown, never "No earnings" (0026).
  // useApi keeps the previous range while the next one loads: a day outside it is unknown, not empty.
  const covered = (d: string) => !!data && data.from <= d && d <= data.to;
  // 0198: a day the feed refused that has nothing on it yet is still loading while a re-read is coming, never "No earnings"
  // and never "didn't load" before the last re-read says so.
  // Review: only while a re-read is coming. If the re-reads stop without an answer (a re-read that errors keeps this
  // data), the day is one that didn't load, with the busy notice and Try again, never "Loading…" for good.
  const refused = useMemo(() => (data ? loadingOf(data.loadingDays) : []), [data]);
  const stillLoading = useMemo(() => new Set(retrying ? refused : []), [refused, retrying]);
  const stuckDays = retrying ? [] : refused;
  const unknownDay = (d: string) => (covered(d) ? (stillLoading.has(d) ? "loading" as const : undefined) : error ? "failed" as const : "loading" as const);
  const failedDays = useMemo(() => new Set(data ? [...failedDaysOf(data.warnings ?? [], data.from, data.to), ...stuckDays] : []), [data, stuckDays.length]);
  // 0118: past days the feed no longer has (also in failedDays). Not a busy service: no retry, their own words.
  const goneDays = useMemo(() => new Set(data ? goneDaysOf(data.warnings ?? []).filter((d) => d >= data.from && d <= data.to) : []), [data]);
  const liveWarnings = useMemo(() => [...(data?.warnings ?? []).filter((w) => !isGoneWarning(w)), ...stuckDays], [data, stuckDays.length]);
  const busyDays = useMemo(() => [...failedDays].filter((d) => !goneDays.has(d)), [failedDays, goneDays]);
  // 0061: days on screen the Nasdaq cross-check hasn't reached yet (useApi re-reads until they're in).
  // 0198 review: a day still loading isn't waiting on the Nasdaq comparison; its own "Loading…" says what's happening.
  const unchecked = useMemo(() => new Set(data && !liveWarnings.length ? checkingOf(data.uncheckedDays).filter((d) => !refused.includes(d)) : []), [data, liveWarnings, refused]);
  // Still checking only while a re-read is coming; after the last one, those times are the feed's alone.
  const checkingDays = retrying ? unchecked : new Set<string>();
  const byDay = useMemo(() => {
    const m: Record<string, EarningsEvent[]> = {};
    for (const e of filtered) (m[e.d] ??= []).push(e);
    return m;
  }, [filtered]);
  const allByDay = useMemo(() => {
    const m: Record<string, EarningsEvent[]> = {};
    for (const e of all) (m[e.d] ??= []).push(e);
    return m;
  }, [all]);
  const macroByDay = useMemo(() => {
    const m: Record<string, MacroEvent[]> = {};
    for (const e of macro.data?.events ?? []) if (["jobs", "cpi", "fomc", "gdp", "pce"].includes(e.key)) (m[e.date] ??= []).push(e);
    return m;
  }, [macro.data]);
  // 0166: past the last date FRED's schedule reaches, the economic tags stop because the dates aren't out yet.
  const unpublishedOn = (d: string) => macroUnpublishedOn(d, macro.data?.knownThrough, macro.data?.events ?? []);
  const gridUnpublished = view !== "day" && weeks.flat().some((d) => (view === "week" || inMonth(d)) && unpublishedOn(d));
  const unpubFrom = macroUnpublishedRange(macro.data?.knownThrough, macro.data?.events ?? [])?.from;

  const step = (dir: number) => {
    let d: string;
    if (view === "month") d = iso(new Date(a.getFullYear(), a.getMonth() + dir, 1));
    else if (view === "week") d = addDays(anchor, 7 * dir);
    else { d = addDays(anchor, dir); while (isWeekend(d)) d = addDays(d, dir); }
    setParam("d", d);
  };
  const openDrawer = (d: string) => { setOpenDay(d); history.replaceState(null, "", `${location.pathname}?${new URLSearchParams({ ...Object.fromEntries(new URL(location.href).searchParams), day: d })}`); };
  const closeDrawer = () => { setOpenDay(null); const u = new URL(location.href); u.searchParams.delete("day"); history.replaceState(null, "", u.pathname + u.search); };

  useEffect(() => {
    document.title = `${MONTHS[a.getMonth()]} earnings, phase by phase · Metaphases`;
  }, [anchor]);

  const label = view === "month" ? `${MONTHS[a.getMonth()]} ${a.getFullYear()}` : view === "week" ? `Week of ${MON3[parse(weeks[0][0]).getMonth()]} ${parse(weeks[0][0]).getDate()}` : fmtLong(anchor).toUpperCase();
  const reported = monthEvents.filter((e) => e.eA != null);
  const viewCount = dayCount(monthEvents, all.filter(inView), today);
  const datedCount = viewCount.shown;
  const kind = filterKind(prefs.filter, prefs.sector || prefs.time);
  const beats = reported.filter((e) => resultOf(e) === "beat").length;

  return (
    <>
      <HomeHero monthCount={view === "month" && data ? datedCount : null} monthLabel={`${MONTHS[a.getMonth()]} ${a.getFullYear()}`} />
      <div className="page-head">
        <div className="title-row">
          <h1 className="headline">
            {view === "day" ? fmtLong(anchor).split(",")[0] : MONTHS[a.getMonth()]} <em>earnings</em>.
          </h1>
          <p className="dek">
            {view === "day" && !loading && data && (unknownDay(anchor) || failedDays.has(anchor)) ? (
              // 0109 review: the dek counts the anchor day now, so a day that didn't load says so, never "none".
              unknownDay(anchor) === "loading" ? "Charting the phases…" : goneDays.has(anchor) ? GONE_DAY_COPY : "This day's earnings didn't load, so we can't say who reports yet."
            ) : datedCount || viewCount.total ? (
              <>
                <b>{datedCount}</b> {viewCount.total > datedCount && kind && kind !== "shown" ? `${kind} ` : ""}{datedCount === 1 ? "company" : "companies"} {view === "day" && anchor < today ? "reported" : datedCount === 1 ? "reports" : "report"} {view === "month" ? "this month" : view === "week" ? "this week" : anchor === today ? "today" : `on ${WEEKDAY_LONG[parse(anchor).getDay()]}`}{viewCount.total > datedCount && <> ({viewCount.total} in all)</>}
                {reported.length > 0 && <> · <b>{Math.round((beats / reported.length) * 100)}%</b> of those reported so far <Term k="beat">beat</Term> on both lines</>}
                . Tap any logo for the full read.
              </>
            ) : loading ? "Charting the phases…" : !data ? "The calendar didn't load, so we can't say who reports yet." : `${NONE_OURS} report ${view === "month" ? "this month" : view === "week" ? "this week" : "on this day"} with these filters.`}
          </p>
        </div>
        <div className="toolbar" data-fab-clear>
          <div className="tgroup">
            <FilterMenu counts={counts} failed={!!error && !data} />
            <AskWeekButton />
            <button className="btn btn-box sq" onClick={onSearch} title="Add a ticker to your watchlist" aria-label="Add ticker"><Icon name="plus" /></button>
            <button className={`btn btn-box sq ${prefs.tiles === "logo" ? "on" : ""}`} onClick={() => actions.setPref("tiles", "logo")} title="Show logos" aria-label="Show logos"><Icon name="image" /></button>
            <button className={`btn btn-box sq mono ${prefs.tiles === "ticker" ? "on" : ""}`} onClick={() => actions.setPref("tiles", "ticker")} title="Show tickers" aria-label="Show tickers, AB">AB</button>
          </div>
          <div className="tgroup">
            <button className="btn btn-box sq" onClick={() => step(-1)} aria-label="Previous"><Icon name="left" /></button>
            <button className="btn btn-box on label" onClick={() => setParam("d", null)} title="Jump to today">{label}</button>
            <button className="btn btn-box sq" onClick={() => step(1)} aria-label="Next"><Icon name="right" /></button>
            {(["day", "week", "month"] as const).map((v) => (
              <button key={v} className={`btn btn-box sq ${view === v ? "on" : ""}`} onClick={() => actions.setPref("view", v)} title={`${v[0].toUpperCase()}${v.slice(1)} view`} aria-label={`${v} view`}><Icon name={v} /></button>
            ))}
          </div>
        </div>
      </div>

      <WeekBrief week={bWeek} current={bWeek.includes(next)} cal={data} calLoading={loading} calError={error} macro={macro.data} macroLoading={macro.loading} />

      {error && !loading && <Notice tone="error">{error} Your watchlist and holdings are safe. <button className="btn btn-box" onClick={retry}>Try again</button></Notice>}
      {goneDays.size > 0 && (() => {
        const g = [...goneDays].sort();
        return <Notice>Reports from {g.length === 1 ? fmtLong(g[0]) : `${fmtDay(g[0])} to ${fmtDay(g[g.length - 1])}`} aren't in our data feed any more: it only keeps about a month of past reports. So we leave those days blank rather than call them quiet.</Notice>;
      })()}
      {data && liveWarnings.length > 0 && (
        <Notice tone="warn">
          {busyDays.length === 0 ? "Part of the calendar didn't load yet — the market data service is busy." : busyDays.length === 1 ? `${fmtLong(busyDays[0])} didn't load yet — the market data service is busy.` : `${busyDays.length} days didn't load yet — the market data service is busy.`} {retrying ? "Retrying in the background; everything else is current." : <>Everything else is current. <button className="link" onClick={retry}>Try again</button></>}
        </Notice>
      )}
      {unchecked.size > 0 && (() => {
        const which = unchecked.size === 1 ? `${WEEKDAY_LONG[parse([...unchecked][0]).getDay()]}'s` : `${unchecked.size} days'`;
        return retrying
          ? <Notice>Still comparing {which} dates and times with Nasdaq's calendar. A time or a <Term k="xcheck">“Nasdaq” note</Term> may fill in over the next few minutes.</Notice>
          : <Notice>We couldn't compare {which} dates and times with Nasdaq's calendar just now, so they're our data feed's alone. <button className="link" onClick={retry}>Check again</button></Notice>;
      })()}
      {data && !liveWarnings.length && (data.pending ?? 0) > 0 && (
        <Notice>Some overseas companies' report dates are still being checked, so a few may be missing for now.</Notice>
      )}
      {prefs.filter === "watch" && store.watch.length === 0 && (
        <Notice>You haven't starred any companies yet. <button className="link" onClick={onSearch}>Find one</button> or <button className="link" onClick={() => actions.loadSampleWatch()}>try a sample watchlist</button>.</Notice>
      )}
      {prefs.filter === "holdings" && store.holdings.length === 0 && (
        <Notice>You haven't added holdings yet. <button className="link" onClick={() => navigate("/compass")}>Open Compass</button> to paste them in — funds count too.</Notice>
      )}

      {gridUnpublished && unpubFrom && <p className="macro-unpub" data-testid="macro-unpub">From {fmtDay(unpubFrom)}: {MACRO_UNPUBLISHED[0].toLowerCase()}{MACRO_UNPUBLISHED.slice(1)}</p>}
      {view === "day" ? (
        <DayView day={anchor} events={byDay[anchor] ?? []} all={allByDay[anchor] ?? []} checking={checkingDays.has(anchor)} loading={unknownDay(anchor) === "loading"} failed={unknownDay(anchor) === "failed" || failedDays.has(anchor)} gone={goneDays.has(anchor)} macro={macroByDay[anchor] ?? []} unpublished={unpublishedOn(anchor)} />
      ) : (
        <div className={`grid ${view}`} onKeyDown={view === "month" ? gridKeys : undefined}>
          {WEEKDAYS.map((w, i) => <div key={w} className={`wd wd-${i}`}><span>{w}</span></div>)}
          {weeks.flat().map((d) =>
            loading && !data ? (
              <div key={d} className="cell"><Skeleton w={60} h={10} /><div className="cell-tiles"><Skeleton w={44} h={44} /><Skeleton w={44} h={44} /><Skeleton w={44} h={44} /></div></div>
            ) : view === "week" ? (
              <WeekColumn key={d} day={d} events={byDay[d] ?? []} all={allByDay[d] ?? []} checking={checkingDays.has(d)} loaded={covered(d) && !stillLoading.has(d)} loading={stillLoading.has(d)} failed={unknownDay(d) === "failed" || failedDays.has(d)} next={next} macro={macroByDay[d] ?? []} />
            ) : (
              <DayCell key={d} day={d} events={byDay[d] ?? []} all={allByDay[d] ?? []} unknown={unknownDay(d) ?? (failedDays.has(d) ? "failed" : undefined)} still={stillLoading.has(d)} inMonth={inMonth(d)} today={today} next={next} macro={macroByDay[d] ?? []} onOpen={() => openDrawer(d)} />
            ),
          )}
        </div>
      )}
      {openDay && <DayDrawer day={openDay} events={byDay[openDay] ?? []} all={allByDay[openDay] ?? []} checking={checkingDays.has(openDay)} unknown={covered(openDay) ? (goneDays.has(openDay) ? "gone" : failedDays.has(openDay) ? "failed" : stillLoading.has(openDay) ? "loading" : undefined) : error ? "failed" : loading ? "loading" : "outside"} macro={macroByDay[openDay] ?? []} unpublished={unpublishedOn(openDay)} onClose={closeDrawer} />}
    </>
  );
}

function WeekColumn({ day, events, all = events, next, macro, failed, loaded, loading = false, checking = false }: { day: string; events: EarningsEvent[]; all?: EarningsEvent[]; next: string; macro: MacroEvent[]; failed?: boolean; loaded?: boolean; loading?: boolean; checking?: boolean }) {
  const d = parse(day);
  const dated = splitClosed(events, todayISO()).dated.length;
  const others = useCellOthers(dated, events, all, todayISO(), !!loaded && !failed && !HOLIDAY[day]);
  const othersBtn = others > 0 && (
    // 0122: the week has no drawer, so the count opens that day's view, where "more reporting" lists them.
    <button className="wcol-others" aria-label={`${others} other ${others === 1 ? "company reports" : "companies report"} on ${fmtLong(day)}: open the day view`} onClick={() => { actions.setPref("view", "day"); setParam("d", day); }}><OthersChip n={others} /></button>
  );
  return (
    <div className={`wcol ${day === next ? "next" : ""}`}>
      <div className="cell-head"><span className="cell-date">{MON3[d.getMonth()]} <b>{String(d.getDate()).padStart(2, "0")}</b></span>{!failed && !loading && !(HOLIDAY[day] && !dated) && <span className="cell-count">{dated}</span>}</div>
      {macro.map((m) => <span key={m.key} className={`mtag kind-${m.kind}`}>{m.name}</span>)}
      {HOLIDAY[day] && <span className="empty-tag">Market closed · {HOLIDAY[day]}</span>}
      {failed && !HOLIDAY[day] && !events.length && <span className="empty-tag unknown-tag">Didn't load</span>}
      {loading && !failed && !HOLIDAY[day] && !events.length && <span className="empty-tag unknown-tag" data-testid="day-loading">Loading…</span>}
      {loaded && !failed && !HOLIDAY[day] && !events.length && (othersBtn || <EmptyTag />)}
      {groupBySession(events).map((g) => (
        <div key={g.h} className="wsess">
          <span className="eyebrow sess-mini"><Phase h={g.h} size={10} /> {sessionLabel(g.h, checking)}</span>
          {g.list.slice(0, 14).map((e) => (
            <button key={e.s} className={`wrow ${toneOf(e) ? `res-${toneOf(e)}` : ""}${e.eA == null && e.x !== "differs" && eventProjected(e, todayISO()) ? " wrow-projected" : ""}`} title={pendingNow(e) ? `${nameOf(e.s)}: figures pending` : e.eA == null && e.x !== "differs" && eventProjected(e, todayISO()) ? `${nameOf(e.s)}: date not confirmed by the company yet` : undefined} onClick={() => setParam("t", e.s)} onMouseEnter={() => prefetchTicker(e.s)}>
              <Tile s={e.s} size={24} /><b>{e.s}</b><span className="muted" title={e.eA != null && e.pA != null ? `${epsIn(e.eA, actCur(e))} excludes one-time items; the release says ${epsIn(e.pA, actCur(e))} a share` : undefined}>{e.eA != null ? epsIn(e.eA, actCur(e)) : <>{epsIn(e.eE, rowCur(e))}{e.eE != null && estTagOf(e.s) && <small className="est-tag"> {estTagOf(e.s)}</small>}</>}</span>
            </button>
          ))}
          {g.list.length > 14 && <span className="muted small">+{g.list.length - 14} more</span>}
        </div>
      ))}
      <UnconfirmedGroup events={events} compact />
      {events.length > 0 && othersBtn}
    </div>
  );
}

function DayView({ day, events, all = events, loading, macro, unpublished = false, failed, gone, checking = false }: { day: string; events: EarningsEvent[]; all?: EarningsEvent[]; loading: boolean; macro: MacroEvent[]; unpublished?: boolean; failed?: boolean; gone?: boolean; checking?: boolean }) {
  const { prefs } = useStore();
  const narrowed = prefs.filter !== "everything" || !!prefs.sector || !!prefs.time;
  const wd = WEEKDAY_LONG[parse(day).getDay()];
  const more = dayCount(events, all, todayISO()).more;
  if (loading) return <div className="dayview">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={52} />)}</div>;
  return (
    <div className="dayview">
      {macro.map((m) => <Notice key={m.key}><b>{m.name}.</b> {m.blurb}</Notice>)}
      {unpublished && <p className="macro-unpub" data-testid="macro-unpub">{MACRO_UNPUBLISHED}</p>}
      {HOLIDAY[day] && <Notice>Markets are closed for {HOLIDAY[day]}.</Notice>}
      {!events.length && !HOLIDAY[day] && (failed
        ? <p className="empty-big">{gone ? GONE_DAY_COPY : "This day's earnings didn't load, so we can't say who reports. Try again in a moment."}</p>
        : <p className="empty-big"><Term k="follow">{NONE_OURS}</Term> report on {wd}{narrowed ? " with these filters" : ""}.{more.length ? <> {more.length === 1 ? "One other company does" : `${more.length} other companies do`}: see “more reporting” below.</> : narrowed ? <> Try <b>Everything</b>.</> : <> Smaller companies, and some listed only overseas, may.</>}</p>)}
      {groupBySession(events).map((g) => (
        <section key={g.h} className="sess">
          <h3 className="sess-head"><Phase h={g.h} size={14} /> {sessionLabel(g.h, checking)} <span className="muted">· {g.list.length}</span></h3>
          {!g.h && !checking && <TbaNote n={g.list.filter((e) => !e.hu).length} />}
          {g.list.map((e) => <EventRow key={e.s} e={e} />)}
        </section>
      ))}
      <UnconfirmedGroup events={events} />
      <MoreReporting more={more} />
    </div>
  );
}
