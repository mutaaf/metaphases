// The only AI code in the main bundle: tiny mount points. Panels, settings and the preview
// load on demand (React.lazy), so first paint stays lean on phones.
import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from "react";
import type { TickerResponse } from "../../../shared/types";
import { openAiSettings, openAsk, useAiSettings, useAiUi, usingOwnKey, type AiTask } from "../../lib/ai";
import { appPath, param, useLocation } from "../../lib/router";

const AiRoot = lazy(() => import("./AiRoot"));
const AiPreview = lazy(() => import("./AiPreview"));
const ExplainMore = lazy(() => import("./ExplainMore"));

/** Animated moon: the loader for anything the AI is writing. */
export function MoonLoader({ size = 14 }: { size?: number }) {
  return <span className="moonload" style={{ width: size, height: size }} aria-hidden />;
}

export function AiSpark({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="ai-spark">
      <path d="M8 1.5l1.4 4.1 4.1 1.4-4.1 1.4L8 12.5 6.6 8.4 2.5 7l4.1-1.4z" fill="currentColor" />
      <circle cx="13" cy="12.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

const ROUTE_TASK: Record<string, { task: AiTask; label: string }> = {
  "/compass": { task: "exposure", label: "Explain my exposure" },
  "/retrace": { task: "retrace", label: "What happened this month" },
};

/** Top-bar entry: opens AI settings (provider, your own key, model). */
export function AiTopButton() {
  const s = useAiSettings();
  return (
    <button className="top-ai" onClick={openAiSettings} aria-label="AI settings" title={usingOwnKey(s) ? "AI: using your own key" : "AI: free brain"}>
      <AiSpark /> <span>AI</span>{usingOwnKey(s) && <i className="top-ai-dot" aria-hidden />}
    </button>
  );
}

/** 0077: true while a keep-clear control (`[data-fab-clear]`: the calendar toolbar, hero buttons, watchlist rows)
 *  sits under the floating pill. An IntersectionObserver whose root margin shrinks the viewport to the pill's box
 *  (plus a small gap) tracks scroll and layout shifts; a MutationObserver picks up keep-clear blocks that mount later. */
function useFabCovers(fab: RefObject<HTMLElement | null>, key: string) {
  const [covers, setCovers] = useState(false);
  useEffect(() => {
    const el = fab.current;
    if (!el || typeof IntersectionObserver === "undefined") { setCovers(false); return; }
    let io: IntersectionObserver | null = null;
    let raf = 0;
    const hits = new Set<Element>();
    const watched = new Set<Element>();
    const build = () => {
      raf = 0;
      io?.disconnect(); hits.clear(); watched.clear();
      // offset* ignore the rise animation's transform, so this is the pill's resting box.
      const gap = 8, vw = document.documentElement.clientWidth, vh = window.innerHeight;
      const top = el.offsetTop - gap, left = el.offsetLeft - gap;
      const bottom = vh - (el.offsetTop + el.offsetHeight) - gap, right = vw - (el.offsetLeft + el.offsetWidth) - gap;
      if (!el.offsetWidth || top < 0 || left < 0) { setCovers(false); return; }
      io = new IntersectionObserver((entries) => {
        for (const e of entries) e.isIntersecting ? hits.add(e.target) : hits.delete(e.target);
        setCovers(hits.size > 0);
      }, { rootMargin: `-${top}px -${Math.max(0, right)}px -${Math.max(0, bottom)}px -${left}px` });
      for (const t of document.querySelectorAll("[data-fab-clear]")) { watched.add(t); io.observe(t); }
      if (!watched.size) setCovers(false);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(build); };
    const mo = new MutationObserver(() => {
      const now = document.querySelectorAll("[data-fab-clear]");
      if (now.length !== watched.size || [...now].some((t) => !watched.has(t))) schedule();
    });
    // The pill's own size changes too (web-font swap on a cold visit), which moves its box.
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    build();
    ro?.observe(el);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => { io?.disconnect(); ro?.disconnect(); mo.disconnect(); window.removeEventListener("resize", schedule); cancelAnimationFrame(raf); };
  }, [fab, key]);
  return covers;
}

/** Floating "Ask" pill (route-aware) + the lazily-loaded panels. */
export function AiLayer() {
  useLocation();
  const ui = useAiUi();
  const path = appPath();
  const sheetOpen = !!param("t");
  const r = ROUTE_TASK[path] ?? { task: "week" as AiTask, label: path === "/learn" ? "Ask a question" : "Ask about this week" };
  const fab = useRef<HTMLButtonElement>(null);
  const shown = !sheetOpen && !ui.ask;
  const covers = useFabCovers(fab, `${shown}|${r.label}`);
  // A keyboard user on the pill keeps it, so focus never drops to <body>. Reset whenever the pill unmounts.
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!shown) setFocused(false); }, [shown]);
  return (
    <>
      {shown && (
        <button ref={fab} className={`ask-fab${covers && !focused ? " ask-fab-aside" : ""}`} onClick={() => openAsk(r.task)} onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))} onBlur={() => setFocused(false)} aria-label={r.label}>
          <AiSpark size={15} /> <span>{r.label}</span>
        </button>
      )}
      {(ui.ask || ui.settings) && (
        <Suspense fallback={<div className="drawer-scrim"><div className="ai-loading"><MoonLoader size={22} /></div></div>}>
          <AiRoot />
        </Suspense>
      )}
    </>
  );
}

/** "What to watch" card inside the ticker sheet. */
export function AiPreviewMount({ data }: { data: TickerResponse }) {
  return (
    <Suspense fallback={null}>
      <AiPreview data={data} />
    </Suspense>
  );
}

/** One-tap entry on the calendar toolbar. */
export function AskWeekButton() {
  return (
    <button className="btn btn-box ask-week" onClick={() => openAsk("week")} title="Ask AI about the reports and macro events ahead">
      <AiSpark /> Ask AI
    </button>
  );
}

/** 0019: "Explain more" under a number's plain-English explanation. Loads (and spends) only after the tap. */
export function ExplainMoreMount(p: { data: TickerResponse; field: string; question: string }) {
  return (
    <Suspense fallback={<p className="ask-wait"><MoonLoader /> Loading…</p>}>
      <ExplainMore {...p} />
    </Suspense>
  );
}
