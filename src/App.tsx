import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarPage } from "./components/Calendar";
import { MacroStrip } from "./components/MacroStrip";
import { Icon, Mark, Notice, Phase, Skeleton, Tile } from "./components/bits";
import { co, nameOf } from "./lib/data";
import { appPath, BASE, href, navigate, param, setParam, useLocation } from "./lib/router";
import { actions, useStore } from "./lib/store";
import { nowNY } from "./lib/dates";
import { mcap } from "./lib/format";
import { useDialog } from "./lib/dialog";
import { prefetchTicker } from "./lib/api";
import { AiLayer, AiTopButton } from "./components/ai/mount";
import { isISODay, SHARE_DAY, SHARE_TICKER } from "./lib/deepLink";
import { isEveryday, LensNote, LensPicker, LensSwitch, TabBar } from "./components/Everyday";

// The calendar ships in the main bundle; every other page loads on demand.
const WatchlistPage = lazy(() => import("./pages/Watchlist"));
const SharedWatchlist = lazy(() => import("./pages/Watchlist").then((m) => ({ default: m.SharedWatchlist })));
const CompassPage = lazy(() => import("./pages/Compass"));
const RetracePage = lazy(() => import("./pages/Retrace"));
const LearnPage = lazy(() => import("./pages/Learn"));
const AboutPage = lazy(() => import("./pages/About"));
const Search = lazy(() => import("./pages/Search"));
const TodayPage = lazy(() => import("./pages/Today"));
const CheckPage = lazy(() => import("./pages/Check"));
// 0155: the ticker sheet (and its charts) is its own chunk, fetched once the first screen is up so a tap opens it
// straight away. A shared /t/SYM link starts the sheet's data request from here, so it runs alongside the chunk.
let sheetWarmed = false;
const loadSheet = () => import("./components/TickerSheet");
const TickerSheet = lazy(() => loadSheet().then((m) => ({ default: m.TickerSheet })));
// Metaphases Kids has its own child-safe shell (no trader UI, no links out), loaded on demand.
const KidsApp = lazy(() => import("./pages/Kids"));

// 0009: a shared /d/2026-11-04 opens the calendar on that day's drawer. Rewritten to the drawer's own ?day= link
// before the first render, so the calendar's 0130 step (move to the shared day's month) sees it.
{ const d = appPath().match(SHARE_DAY)?.[1]; if (isISODay(d)) { const q = new URLSearchParams(location.search); q.set("day", d); history.replaceState(history.state, "", `${href(`/?${q}`)}${location.hash}`); } }

// Everyday investors on a phone land on Today the first time the app opens (not on later Calendar taps).
let landed = false;

const NAV = [
  { path: "/today", label: "Today" },
  { path: "/", label: "Calendar" },
  { path: "/check", label: "Hype Check" },
  { path: "/watchlist", label: "Watchlist" },
  { path: "/compass", label: "Compass" },
  { path: "/retrace", label: "Retrace" },
  { path: "/learn", label: "Learn" },
  { path: "/kids", label: "Kids" },
  { path: "/about", label: "About" },
];

/** 0009: a /d/ link whose date isn't a real day: plain words and a way back, never a 404. */
function BadDayPage() {
  useEffect(() => { document.title = "That date isn't on the calendar · Metaphases"; }, []);
  return (
    <div className="page" data-testid="bad-day">
      <span className="eyebrow">Shared day</span>
      <h1>That date isn't on the calendar</h1>
      <p className="muted" style={{ maxWidth: "52ch", margin: "12px 0 20px" }}>The link you opened points to a day that doesn't exist, so there's nothing to show for it. The calendar has every report this week and beyond.</p>
      <a className="cta cta-primary" href={href("/")} onClick={(e) => { e.preventDefault(); navigate("/"); }}>Open the calendar</a>
    </div>
  );
}

/** The sheet's frame (header from the universe), shown while its chunk is on the way or if the chunk can't load. */
function SheetFrame({ symbol, onClose, failed }: { symbol: string; onClose: () => void; failed?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, onClose, { initialFocus: "self" });
  const { watch } = useStore();
  const c = co(symbol);
  const name = nameOf(symbol);
  const w = watch.some((x) => x.s === symbol);
  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="drawer sheet" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-busy={!failed} aria-label={`${name} earnings`} onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <Tile s={symbol} size={56} force="logo" />
          <div className="sheet-id">
            <span className="eyebrow">{symbol} · {c?.sec || "—"}{c && c.mc > 0 ? <span className="sheet-cap">{` · ${mcap(c.mc)}`}</span> : null}</span>
            <h2>{name}</h2>
            {!failed && <Skeleton w={160} h={18} />}
          </div>
          <div className="sheet-actions">
            <button className={`btn btn-box ${w ? "on" : ""}`} onClick={() => actions.toggleWatch(symbol)} aria-pressed={w}><Icon name="star" size={14} /> {w ? "Watching" : "Watch"}</button>
            <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
        </header>
        {failed
          ? <Notice tone="error">This company's page didn't load (the connection may have dropped). <button className="link" onClick={() => location.reload()}>Reload</button></Notice>
          : <div className="sheet-body">{[90, 140, 200, 160].map((h, i) => <Skeleton key={i} h={h} />)}</div>}
      </aside>
    </div>
  );
}

/** A sheet chunk that fails to load shows the frame with a reload, not a blank app. */
class SheetBoundary extends Component<{ symbol: string; onClose: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <SheetFrame symbol={this.props.symbol} onClose={this.props.onClose} failed /> : this.props.children; }
}

function PageSkeleton() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <Skeleton w={120} h={11} />
      <Skeleton w="62%" h={56} />
      <Skeleton w="48%" h={18} />
      <Skeleton h={240} />
    </div>
  );
}

export default function App() {
  const loc = useLocation();
  const { prefs } = useStore();
  const [search, setSearch] = useState(false);
  const path = appPath();

  useEffect(() => {
    if (landed) return;
    landed = true;
    // Kids mode (/kids) is its own place: the home page always opens the grown-up app, whatever was picked.
    if (prefs.lens === "everyday" && path === "/" && !location.search && matchMedia("(max-width: 760px)").matches) navigate("/today", true);
  }, []);

  useEffect(() => {
    if (sheetWarmed || path === "/kids" || path.startsWith("/kids/")) return; // the kids shell never opens the trader sheet
    sheetWarmed = true;
    const warm = () => { loadSheet().catch(() => {}); };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm, { timeout: 3000 }); else setTimeout(warm, 1500);
  }, [path]);

  const sheetSym = param("t")?.toUpperCase();
  useEffect(() => { if (sheetSym) prefetchTicker(sheetSym); }, [sheetSym]);

  // Share URLs: /t/AAPL opens the calendar with AAPL's sheet on top.
  useEffect(() => {
    const m = path.match(SHARE_TICKER);
    if (m) navigate(`/?t=${m[1].toUpperCase()}`, true);
  }, [path]);

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", prefs.theme);
  }, [prefs.theme]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector(".lens-scrim")) return; // the lens picker is up: answer it first
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); }
      else if (e.key === "/" && !(e.target as HTMLElement).closest("input,textarea")) { e.preventDefault(); setSearch(true); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);

  // New page → top of the page (not when only the query changes, e.g. opening a sheet).
  useEffect(() => { if (!location.hash) window.scrollTo({ top: 0 }); }, [path]);

  if (path === "/kids" || path.startsWith("/kids/")) return <Suspense fallback={<PageSkeleton />}><KidsApp /></Suspense>;

  const t = param("t");
  const dark = prefs.theme === "dark" || (prefs.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const openSearch = () => setSearch(true);
  const closeSheet = () => setParam("t", null);
  const page =
    path === "/watchlist" ? <WatchlistPage onSearch={openSearch} /> :
    path === "/w" ? <SharedWatchlist onSearch={openSearch} /> :
    path === "/compass" ? <CompassPage /> :
    path === "/retrace" ? <RetracePage /> :
    path === "/learn" ? <LearnPage /> :
    path === "/about" ? <AboutPage /> :
    path === "/today" ? <TodayPage /> :
    path === "/check" ? <CheckPage /> :
    SHARE_DAY.test(path) && !isISODay(path.match(SHARE_DAY)?.[1]) ? <BadDayPage /> :
    <CalendarPage onSearch={openSearch} />;
  const ny = nowNY();
  // Today and Hype Check are single-purpose phone screens: no macro strip, no floating Ask (they have their own).
  const focusRoute = path === "/today" || path === "/check";

  return (
    <div className={`app lens-${isEveryday(prefs.lens) ? "everyday" : "trader"}${focusRoute ? " focus-route" : ""}`} data-loc={loc}>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="top">
        <a className="brand" href={href("/")} onClick={(e) => { e.preventDefault(); navigate("/"); }} aria-label="Metaphases home"><Mark /> <span>Metaphases</span></a>
        <nav className="nav" aria-label="Sections">
          {NAV.map((n) => (
            <a key={n.path} href={href(n.path)} className={path === n.path ? "on" : ""} aria-current={path === n.path ? "page" : undefined} onClick={(e) => { e.preventDefault(); navigate(n.path); }}>{n.label}</a>
          ))}
        </nav>
        {/* 0005: the ⌘K hint is drawn by CSS so the button's name ("Search ticker") holds all its visible text. */}
        <button className="top-search" onClick={openSearch} aria-label="Search ticker"><Icon name="search" size={14} /> <span>Search ticker</span> <kbd className="kbd-k" aria-hidden="true" /></button>
        <a className="top-app" href={`${BASE}/app/`} aria-label="Get the Moon Club app"><img src={`${BASE}/app/icon-64.png`} alt="" width={22} height={22} /><span>Moon Club app</span></a>
        <AiTopButton />
        <a className="top-icon gh" href="https://github.com/mutaaf/metaphases" target="_blank" rel="noreferrer" aria-label="Source on GitHub"><Icon name="github" /></a>
        <button className="top-icon" onClick={() => actions.setPref("theme", dark ? "light" : "dark")} aria-label={dark ? "Switch to light" : "Switch to dark"}><Icon name={dark ? "sun" : "moon"} /></button>
      </header>
      <div className="frame">
        {!focusRoute && <MacroStrip />}
        <main id="main" tabIndex={-1}>{!t && !focusRoute && <LensNote />}<Suspense fallback={<PageSkeleton />}>{page}</Suspense></main>
        <footer className="legend">
          <div className="legend-keys">
            <span className="eyebrow">Legend:</span>
            <span className="lk res-beat">Beat</span><span className="lk res-mixed">Mixed</span><span className="lk res-miss">Miss</span>
            <span className="lk lk-upcoming">No mark · upcoming</span>
            <span className="lk"><Phase h="bmo" size={11} /> Before open</span>
            <span className="lk"><Phase h="dmh" size={11} /> During hours</span>
            <span className="lk"><Phase h="amc" size={11} /> After close</span>
            <span className="lk"><Phase h="" size={11} /> Time TBD</span>
          </div>
          <span className="eyebrow">Data · Finnhub · FRED · Nasdaq · Yahoo</span>
        </footer>
      </div>
      <footer className="colophon">
        <span className="eyebrow">Charted in Texas by <a href="https://mutaafaziz.com">Mutaaf Aziz</a> · grades are explained, never advice · <a href={href("/about")} onClick={(e) => { e.preventDefault(); navigate("/about"); }}>sibling of Market Digest &amp; Compass</a> · <a href={href("/guide/")}>Guide</a></span>
        <LensSwitch />
        <span className="eyebrow">{ny.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }).toUpperCase()}</span>
      </footer>
      <TabBar />
      <LensPicker />
      {t && <SheetBoundary key={t.toUpperCase()} symbol={t.toUpperCase()} onClose={closeSheet}><Suspense fallback={<SheetFrame symbol={t.toUpperCase()} onClose={closeSheet} />}><TickerSheet symbol={t.toUpperCase()} onClose={closeSheet} /></Suspense></SheetBoundary>}
      {search && <Suspense fallback={null}><Search onClose={() => setSearch(false)} /></Suspense>}
      <AiLayer />
    </div>
  );
}
