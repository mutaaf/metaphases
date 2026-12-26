import { useEffect, useMemo, useRef, useState } from "react";
import { useTicker } from "../lib/api";
import { co, nameOf } from "../lib/data";
import { daysBetween, fmtShort, todayISO } from "../lib/dates";
import { href, navigate, param, setParam, useLocation } from "../lib/router";
import { actions, useStore } from "../lib/store";
import { GradeBadge, Icon, Phase, Skeleton, Term, Tile } from "../components/bits";
import { PageHero } from "../components/Hero";
import { IcsButtons } from "../components/Depth";
import { PopularChips } from "../components/PopularChips";
import { isDated } from "../../shared/pending";
import { glyphSession } from "../../shared/contestedTime";
import { parseWatchShare, WATCH_SHARE_MAX, watchSharePath } from "../../shared/watchShare";


/** `shared` (0174): a row on someone else's list. No "Buy below" cell (that's the viewer's own note, empty by
 *  definition here, and it would read like a missing buy price), and the grades stay on phones too. */
function WatchRow({ s, buy, note, shared }: { s: string; buy?: number; note?: string; shared?: boolean }) {
  const { data, loading } = useTicker(s);
  const today = todayISO();
  const n = isDated(data?.next) ? daysBetween(today, data.next.date) : null;
  const below = buy && data?.quote ? data.quote.price <= buy : false;
  return (
    <button className={`wl-row${shared ? " shared" : ""}${below ? " alert" : ""}`} onClick={() => setParam("t", s)} aria-label={`${nameOf(s)}${data?.justReported ? ", just reported" : data?.next?.status === "results-pending" ? ", results expected, none in yet" : data?.next?.status === "checking" ? ", no figures yet, report date being checked" : data?.next ? (data.next.undated ? ", report date not found yet" : data.next.closed || data.next.overdue ? ", report date not confirmed" : data.next.projected && !data.next.nasdaq ? `, expected around ${fmtShort(data.next.date)}, date not confirmed` : `, reports ${fmtShort(data.next.date)}${data.next.feedDay ? ", date not confirmed" : ""}`) : ""}${below ? ", at or below your buy price" : ""}`}>
      <Tile s={s} size={44} />
      <span className="wl-id"><b>{s}</b><span className="muted">{data?.profile?.name ?? nameOf(s)}</span>{note && <span className="wl-note">“{note}”</span>}</span>
      <span className="wl-next">
        {loading && !data ? <Skeleton w={90} /> : data?.justReported ? <span className="muted small">Reported {data.justReported.date === today ? "today" : fmtShort(data.justReported.date)}</span> : data?.next?.status === "results-pending" ? <span className="muted small">Results expected, none in yet</span> : data?.next?.status === "checking" ? <span className="muted small">Date being checked</span> : data?.next?.undated ? <span className="muted small">Date not found yet</span> : data?.next?.closed || data?.next?.overdue ? <span className="muted small">Date not confirmed</span> : data?.next ? (
          (() => { const g = glyphSession(data.next); return <><Phase h={g.h} usual={g.usual} size={14} projected={(!!data.next.projected && !data.next.nasdaq) || !!data.next.feedDay} /> <span><b>{data.next.projected && !data.next.nasdaq ? "~" : ""}{fmtShort(data.next.date)}</b><span className="eyebrow">{n === 0 ? "today" : `in ${n}d`}{g.usual ? " · usual time" : ""}</span></span></>; })()
        ) : <span className="muted small">No date yet</span>}
      </span>
      <span className="wl-num"><span className="eyebrow">Price</span>{data?.quote ? `$${data.quote.price.toFixed(2)}` : "—"}</span>
      {!shared && <span className="wl-num"><span className="eyebrow">Buy below</span>{buy ? `$${buy.toFixed(2)}` : "—"}</span>}
      <span className="wl-grades"><GradeBadge g={data?.setup.grade ?? null} size="sm" /><GradeBadge g={data?.compass.grade ?? null} size="sm" /></span>
    </button>
  );
}

export default function WatchlistPage({ onSearch }: { onSearch: () => void }) {
  const { watch } = useStore();
  useEffect(() => { document.title = "Your watchlist, in phases · Metaphases"; }, []);
  return (
    <div className="page">
      <PageHero
        eyebrow={`Watchlist · ${watch.length} ${watch.length === 1 ? "company" : "companies"}`}
        title={<>Your <em>watchlist</em>.</>}
        dek={<>Every name you're tracking, when it reports next, and whether it's under your buy price. Grades: <Term k="setup">setup</Term> · <Term k="compass">Compass</Term>.</>}
        primary={{ label: "Add a company", onClick: onSearch, icon: "plus" }}
        secondary={{ label: "Filter the calendar to these", onClick: () => { actions.setPref("filter", "watch"); navigate("/"); } }}
      />
      {watch.length === 0 ? (
        <section className="empty-cta">
          <span className="empty-moon"><Phase h="" size={44} /></span>
          <h2>Nothing in orbit yet.</h2>
          <p className="muted">Star a company and Metaphases tracks its next report, its setup and how far it is from your buy price.</p>
          <button className="cta cta-primary" onClick={onSearch}><Icon name="star" size={14} /> Star your first company</button>
          <PopularChips label="Or one tap:" />
          <button className="cta cta-ghost" onClick={() => actions.loadSampleWatch()}>Try a sample watchlist</button>
        </section>
      ) : (
        <>
          <div className="wl" data-fab-clear>{watch.map((w) => <WatchRow key={w.s} s={w.s} buy={w.buy} note={w.note} />)}</div>
          <PopularChips label="Add a popular one:" />
          <IcsButtons symbols={watch.map((w) => w.s)} />
          <ShareListBox symbols={watch.map((w) => w.s)} />
        </>
      )}
    </div>
  );
}

/** 0016: "Copy link" for the whole list. The link carries only the symbols (no buy prices, no notes). If the
 *  clipboard isn't available (an old browser, an insecure frame) the link shows in a field she can select. */
function ShareListBox({ symbols }: { symbols: string[] }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const field = useRef<HTMLInputElement>(null);
  const syms = symbols.slice(0, WATCH_SHARE_MAX);
  const url = `${location.origin}${href(watchSharePath(syms))}`;
  useEffect(() => { if (state === "manual") field.current?.select(); }, [state]);
  const copy = () => {
    try {
      if (!navigator.clipboard?.writeText) { setState("manual"); return; }
      navigator.clipboard.writeText(url).then(() => setState("copied"), () => setState("manual"));
    } catch { setState("manual"); }
  };
  return (
    <div className="ics wl-share" data-testid="wl-share" data-fab-clear>
      <div>
        <b>Share this list.</b>
        <span className="muted small"> The link carries only the {syms.length === 1 ? "ticker" : `${syms.length} tickers`}, never your buy prices or notes.{symbols.length > WATCH_SHARE_MAX ? ` Links hold the first ${WATCH_SHARE_MAX}.` : ""}</span>
      </div>
      <div className="row">
        <button className="btn btn-box on" onClick={copy}><Icon name="share" size={12} /> {state === "copied" ? "Link copied" : "Copy link"}</button>
      </div>
      <span className="sr-only" role="status">{state === "copied" ? "Link copied" : ""}</span>
      {state === "manual" && <input ref={field} className="wl-share-url" readOnly value={url} aria-label="Link to this list" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}

const SHOWN = 12;
/** 0016: /w?s=AAPL,MSFT, a list someone shared. Read-only: nothing is saved until "Add all" is tapped. */
export function SharedWatchlist({ onSearch }: { onSearch: () => void }) {
  const loc = useLocation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const syms = useMemo(() => parseWatchShare(param("s"), (s) => !!co(s)), [loc]);
  const { watch } = useStore();
  const [added, setAdded] = useState<number | null>(null);
  // A stranger sets the list's length: open the first 12 rows (each reads a sheet), the rest on a tap.
  const [all, setAll] = useState(false);
  useEffect(() => { document.title = syms.length ? `${syms.length} ${syms.length === 1 ? "earnings report" : "earnings"} to watch · Metaphases` : "A shared watchlist · Metaphases"; }, [syms.length]);
  const have = new Set(watch.map((w) => w.s));
  const missing = syms.filter((s) => !have.has(s));
  if (!syms.length) {
    return (
      <div className="page" data-testid="shared-list">
        <section className="empty-cta">
          <span className="empty-moon"><Phase h="" size={44} /></span>
          <h1>This shared list is empty.</h1>
          <p className="muted">The link has no company we follow, so there's nothing to show. It may have been cut short when it was copied.</p>
          <button className="cta cta-primary" onClick={() => navigate("/watchlist")}>Open your watchlist</button>
          <button className="cta cta-ghost" onClick={onSearch}><Icon name="search" size={14} /> Find a company</button>
        </section>
      </div>
    );
  }
  const n = syms.length;
  const addLabel = missing.length === n ? (n === 1 ? "Add it to my watchlist" : `Add all ${n} to my watchlist`) : `Add the ${missing.length} I don't have`;
  // 0174: the companies come first (she came from a group chat to see which ones and when), then the buttons.
  return (
    <div className="page wl-shared-page" data-testid="shared-list">
      <PageHero
        eyebrow={`Shared list · ${n} ${n === 1 ? "company" : "companies"}`}
        title={<>A shared <em>watchlist</em>.</>}
        dek={<>When {n === 1 ? "it reports" : "each reports"} next and how it's set up. Grades: <Term k="setup">setup</Term> · <Term k="compass">Compass</Term>.</>}
      />
      <div className="wl wl-shared" data-fab-clear>{(all ? syms : syms.slice(0, SHOWN)).map((s) => <WatchRow key={s} s={s} shared />)}</div>
      {!all && n > SHOWN && <button className="cta cta-ghost wl-more" data-fab-clear onClick={() => setAll(true)}>Show all {n}</button>}
      <div className="cta-row wl-shared-cta" data-fab-clear>
        {missing.length > 0 && <button className="cta cta-primary" onClick={() => setAdded(actions.addWatch(syms))}>{addLabel}<Icon name="star" size={14} /></button>}
        <button className="cta cta-secondary" onClick={() => navigate("/watchlist")}>Open my watchlist</button>
      </div>
      <p className="muted small wl-added" role="status" data-testid="shared-status">
        {added != null ? `Added ${added} to your watchlist.` : !missing.length ? "All of these are on your watchlist already." : "Nothing is saved on your device until you add them."}
      </p>
      <IcsButtons symbols={syms} />
    </div>
  );
}
