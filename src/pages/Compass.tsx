import { useEffect, useMemo, useRef, useState } from "react";
import type { EarningsEvent } from "../../shared/types";
import { useCalendar, useTicker } from "../lib/api";
import { ETFS, ETF_ASOF, UNIVERSE, heldVia, nameOf } from "../lib/data";
import { dateMark, disagreeWhy } from "../lib/dateMark";
import { addDays, fmtShort, todayISO, weekOf } from "../lib/dates";
import { money } from "../lib/format";
import { setParam } from "../lib/router";
import { actions, useStore, type Holding } from "../lib/store";
import { Notice, Phase, Skeleton, Term, Tile } from "../components/bits";
import { PageHero } from "../components/Hero";
import { ScreenshotImport } from "../components/ScreenshotImport";
import { parseHoldings } from "../lib/holdings";
import delistedFile from "../../data/delisted.json" with { type: "json" };
import { delistedName, goneHoldings, renameHolding, type DelistedFile } from "../../shared/delisted";
import { shortName } from "../../shared/plain";
import { classifyOutside, outsideLine } from "../lib/compassUnknown";

/** 0226: symbols that stopped trading or trade under a new ticker (EDGAR, `npm run settle:delisted`). */
const DELISTED = delistedFile as unknown as DelistedFile;

/** 0182: at most this many direct holdings with no calendar row are checked against their sheet for an undated next report. */
const UNDATED_CHECKS = 6;

/**
 * 0182: a stock you hold directly whose next report has no date at all (Goldman: the feed skips its December quarter and
 * projects April's). The calendar has no row for it, so without this it vanished from Compass. Rendered only when its
 * sheet says the quarter's date isn't found; its money isn't placed in a week, since the week isn't known.
 */
function UndatedRow({ s, dollars }: { s: string; dollars: number }) {
  const { data } = useTicker(s);
  const n = data?.next;
  // Review: past the usual day with still no feed row, the worker says "not confirmed" (overdue, no date): listed too.
  const late = !!n?.overdue && !n.date;
  if (!n?.undated && !late) return null;
  const name = data?.profile?.name ?? nameOf(s);
  return (
    <button className="ex-row" data-testid="ex-undated" onClick={() => setParam("t", s)}>
      <span className="ex-date ex-unconfirmed">{late ? "Date not confirmed" : "Date not found yet"} <Phase h="" size={11} projected /></span>
      <Tile s={s} size={30} />
      <span className="erow-id">
        <b>{s}</b>
        {name !== s && <span className="muted ex-name">{name}</span>}
        <span className="erow-proj" title={n?.early ? "The data feed projects a day weeks before this company usually reports this quarter, so we don't show that day." : "The data feed has no date for this quarter yet, so we don't show one; it's usually out when it was a year earlier."}>{late ? "No results in yet" : n.around ? `Usually ${n.around}` : "Next quarter's date not found"}</span>
      </span>
      <span className="ex-via muted small">direct</span>
      <b className="ex-amt">{money(dollars)}</b>
    </button>
  );
}

/** "TECH", "TECH and ZI", "AES, TECH and ZI". */
const andList = (xs: string[]) => xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/**
 * 0237: holdings outside the companies on our calendar with no row in the window. Each one's sheet says why (it reports
 * after the window, its date isn't found, or we truly have nothing on it), so KB Home is never called "not followed".
 * A fixed number of sheet reads (hooks can't vary in count); any past that are named as not looked up here.
 */
function OutsideLines({ syms, today, to, partial }: { syms: string[]; today: string; to: string; partial: boolean }) {
  const sheets = Array.from({ length: UNDATED_CHECKS }, (_, i) => useTicker(syms[i] ?? null));
  // Review: a slot keeps its previous symbol's sheet while the next one loads, so a sheet counts only for its own symbol.
  const checked = syms.slice(0, UNDATED_CHECKS).map((s, i) => {
    const r = sheets[i];
    const own = r.data?.symbol?.toUpperCase() === s.toUpperCase() && !r.loading ? r.data : null;
    return { s, k: classifyOutside(own, r.loading ? null : r.error, today, to, partial) };
  });
  const unfollowed = checked.filter((c) => c.k.kind === "unfollowed").map((c) => c.s);
  const rest = syms.slice(UNDATED_CHECKS);
  return (
    <>
      {checked.map(({ s, k }) => {
        const line = outsideLine(s, k, to);
        return line && <p key={s} className="muted small" data-testid="ex-outside" data-s={s} data-kind={k.kind}>{line}</p>;
      })}
      {unfollowed.length > 0 && <p className="muted small" data-testid="ex-unknown">We don't follow {andList(unfollowed)} yet, so {unfollowed.length === 1 ? "its" : "their"} reports aren't shown here.</p>}
      {rest.length > 0 && <p className="muted small" data-testid="ex-outside-rest">{andList(rest)} {rest.length === 1 ? "wasn't" : "weren't"} looked up here; open {rest.length === 1 ? "its sheet" : "their sheets"} for the next report date.</p>}
    </>
  );
}

const SAMPLE = "VOO 25000\nQQQ 12000\nSCHD 8000\nAAPL 4000\nNVDA 3000";

export { parseHoldings };

export default function CompassPage() {
  const { holdings } = useStore();
  const [text, setText] = useState(holdings.map((h) => `${h.s} ${h.v}`).join("\n"));
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const today = todayISO();
  const from = weekOf(today)[0];
  const to = addDays(from, 7 * 9 - 3);
  const { data, loading } = useCalendar(from, to);
  useEffect(() => { document.title = "Compass: what reports with your money · Metaphases"; }, []);

  const total = holdings.reduce((a, h) => a + h.v, 0);
  const exposure = useMemo(() => {
    const rows: { e: EarningsEvent; dollars: number; via: string[] }[] = [];
    for (const e of data?.events ?? []) {
      if (e.d < today) continue;
      const direct = holdings.find((h) => h.s === e.s);
      const v = heldVia(e.s, holdings);
      const dollars = (direct?.v ?? 0) + v.reduce((a, x) => a + x.dollars, 0);
      if (dollars > 0) rows.push({ e, dollars, via: [...(direct ? ["direct"] : []), ...v.map((x) => x.etf)] });
    }
    // 0064: a row projected onto a market holiday has no real date yet, so it sorts last.
    return rows.sort((a, b) => Number(!!a.e.c) - Number(!!b.e.c) || a.e.d.localeCompare(b.e.d));
  }, [data, holdings, today]);
  const marked = useMemo(() => exposure.map((r) => dateMark(r.e, today)), [exposure, today]);
  const weeks = useMemo(() => {
    const w: Record<string, { dollars: number; names: string[] }> = {};
    for (const r of exposure) { if (r.e.c) continue; const k = weekOf(r.e.d)[0]; (w[k] ??= { dollars: 0, names: [] }); w[k].dollars += r.dollars; w[k].names.push(r.e.s); }
    return Object.entries(w).sort();
  }, [exposure]);
  // 0182: direct stock holdings the calendar has no row for in these nine weeks: checked for a next report with no date.
  // 0226: pasted holdings that stopped trading (TECH) or trade under a new ticker (ZI → GTM): named, never silent.
  const gone = useMemo(() => goneHoldings(holdings, DELISTED, (s) => { const n = UNIVERSE[s] ? nameOf(s) : delistedName(DELISTED, s); return n ? shortName(n) : s; }), [holdings]);
  // Held directly and with no report row (a gone company's rows are dropped by the worker; a renamed ticker's usually stop).
  const goneIdle = holdings.filter((h) => gone.some((g) => g.s === h.s) && !exposure.some((r) => r.e.s === h.s));
  const goneDollars = goneIdle.reduce((a, h) => a + h.v, 0);
  // Only the old ticker changes in the box: anything typed but not yet mapped stays as written.
  const swapTo = (from: string, to: string) => {
    setText((t) => t.split("\n").map((l) => l.replace(new RegExp(`^(\\s*)${from.replace(/\./g, "\\.")}(?![A-Za-z.\\-])`, "i"), `$1${to}`)).join("\n"));
    actions.setHoldings(renameHolding(holdings, from, to));
  };
  const unplaced = useMemo(() => loading || !data ? [] : holdings.filter((h) => !ETFS[h.s] && UNIVERSE[h.s] && !gone.some((g) => g.s === h.s) && !exposure.some((r) => r.e.s === h.s)).slice(0, UNDATED_CHECKS), [loading, data, holdings, exposure, gone]);
  // 0226: a stock outside the companies we follow (GTM, once ZI is swapped for it) with no report row: said, not silent.
  const unknown = loading || !data ? [] : [...new Set(holdings.filter((h) => !ETFS[h.s] && !UNIVERSE[h.s] && !gone.some((g) => g.s === h.s) && !exposure.some((r) => r.e.s === h.s)).map((h) => h.s))];
  const maxW = Math.max(1, ...weeks.map(([, v]) => v.dollars));
  const reporting = exposure.reduce((a, r) => a + r.dollars, 0);
  const trySample = () => { setText(SAMPLE); actions.setHoldings(parseHoldings(SAMPLE)); };
  const pasteYours = () => { inputRef.current?.focus(); inputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); };

  return (
    <div className="page">
      <PageHero
        eyebrow="Compass · your exposure"
        title={<>Your money, <em>in phases</em>.</>}
        dek={<>Paste what you own (stocks or funds) and Compass shows which reports actually move your money over the next two months, <Term k="lookthrough">looking through</Term> your funds to the companies inside.</>}
        primary={holdings.length ? { label: "Paste a new portfolio", onClick: pasteYours } : { label: "Try a sample portfolio", onClick: trySample }}
        secondary={holdings.length ? { label: "Try the sample instead", onClick: trySample } : { label: "Paste yours", onClick: pasteYours }}
      />
      <div className="compass">
        <section className="card">
          <h4 className="eyebrow">Your holdings · one per line, ticker and dollar value</h4>
          <label className="sr-only" htmlFor="holdings-input">Your holdings</label>
          <textarea id="holdings-input" ref={inputRef} className="holdings-input" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={"VOO 25000\nQQQ 12k\nAAPL 4,000\nSCHD 8000"} />
          <div className="row gap">
            <button className="cta cta-primary" onClick={() => actions.setHoldings(parseHoldings(text))}>Map my exposure</button>
            {holdings.length > 0 && <button className="cta cta-ghost" onClick={() => { setText(""); actions.setHoldings([]); }}>Clear</button>}
          </div>
          <ScreenshotImport holdings={holdings} onSaved={(h) => setText(h.map((x) => `${x.s} ${x.v}`).join("\n"))} />
          <p className="muted small">Saved only in this browser. Funds we can see inside: {Object.keys(ETFS).sort().join(", ")} (top 10 holdings as of {ETF_ASOF}).</p>
        </section>

        {holdings.length === 0 && (
          <section className="empty-cta quiet" aria-label="What Compass shows you">
            <span className="empty-moon"><Phase h="bmo" size={40} /></span>
            <h2>See your portfolio's earnings season.</h2>
            <p className="muted">Paste a few lines like <code>VOO 25000</code>. Funds count: we look inside them for you.</p>
            <ul className="preview-list">
              <li><b>Money riding on reports</b><span className="muted">how much of your portfolio reports in the next two months</span></li>
              <li><b>Week by week</b><span className="muted">which weeks matter most to you</span></li>
              <li><b>Every report that touches you</b><span className="muted">direct holdings plus the companies inside your funds</span></li>
            </ul>
          </section>
        )}

        {holdings.length > 0 && (
          <>
            <div className="stat-row">
              <div className="stat"><span className="eyebrow">Portfolio</span><b>{money(total)}</b></div>
              <div className="stat"><span className="eyebrow">Reports touching it</span><b>{exposure.length}</b></div>
              <div className="stat"><span className="eyebrow">Money riding on reports</span><b>{money(reporting)}</b><span className="muted small">{total ? `${((reporting / total) * 100).toFixed(0)}% of your portfolio` : ""}</span></div>
            </div>
            {gone.length > 0 && (
              <section className="card gone-card" data-testid="ex-gone" aria-label="Holdings that no longer trade under this ticker">
                <h4 className="eyebrow">{gone.length === 1 ? "One holding needs a look" : `${gone.length} holdings need a look`}</h4>
                {gone.map((g) => (
                  <p key={g.s} className="gone-line" data-testid="ex-gone-line" data-s={g.s}>
                    <b>{g.s}</b>: {g.line}
                    {g.to && <> <button className="link" data-testid="ex-gone-swap" onClick={() => swapTo(g.s, g.to!)}>Use {g.to} instead</button></>}
                  </p>
                ))}
                {goneDollars > 0 && <p className="muted small" data-testid="ex-gone-money">The {money(goneDollars)} in {andList([...new Set(goneIdle.map((h) => h.s))])} counts in your portfolio but not in money riding on reports.</p>}
              </section>
            )}
            <section className="card">
              <h4 className="eyebrow">Week by week</h4>
              {loading && <Skeleton h={120} />}
              {!loading && weeks.length === 0 && <p className="muted small" data-testid="wk-empty">None of your holdings has a dated report in the next nine weeks.</p>}
              {weeks.length > 0 && <div className="wk-bars">
                {weeks.map(([wk, v]) => (
                  <div key={wk} className="wk-bar">
                    <span className="wk-track"><span className="wk-fill" style={{ height: `${(v.dollars / maxW) * 100}%` }} /></span>
                    <b>{money(v.dollars)}</b>
                    <span className="eyebrow">{fmtShort(wk)}</span>
                    <span className="wk-names">{v.names.slice(0, 3).join(" · ")}{v.names.length > 3 ? ` +${v.names.length - 3}` : ""}</span>
                  </div>
                ))}
              </div>}
            </section>
            <section className="card">
              <h4 className="eyebrow">Every report that touches your money</h4>
              {(() => {
                // 0070: the same two notes as the day drawer, so a date the company hasn't confirmed never reads as fact.
                const nx = marked.filter((m) => m?.kind === "differs").length;
                const nf = exposure.filter((r, i) => marked[i]?.kind === "differs" && r.e.xf).length; // 0099
                const np = marked.filter((m) => m?.kind === "projected").length;
                return (nx > 0 || np > 0) && (
                  <div data-testid="ex-notes">
                    {nx > 0 && <Notice><Term k="xcheck">{nx === 1 ? "One date here isn't confirmed" : `${nx} dates here aren't confirmed`}</Term>: {disagreeWhy(nx, nf)} Our feed and Nasdaq disagree, so check the company's own announcement.</Notice>}
                    {np > 0 && <Notice><Term k="unconfirmed">{np === 1 ? "One date here is projected" : `${np} dates here are projected`}</Term>: we haven't found {np === 1 ? "the company's announcement" : "the companies' announcements"} yet, so {np === 1 ? "it" : "they"} can move. Marked “Projected date” below.</Notice>}
                  </div>
                );
              })()}
              {exposure.map(({ e, dollars, via }, i) => {
                const m = marked[i];
                const name = nameOf(e.s);
                return (
                  <button key={e.s + e.d} className="ex-row" onClick={() => setParam("t", e.s)}>
                    {m?.kind === "closed"
                      // 0064: projected onto a market holiday, so not a real date yet.
                      ? <span className="ex-date ex-unconfirmed" data-testid="ex-unconfirmed" title={`Our data feed projects ${fmtShort(e.d)} (${e.c}), when markets are closed`}>Date not confirmed <Phase h="" size={11} projected /></span>
                      : <span className="ex-date">{fmtShort(e.d)} <Phase h={e.h} size={11} projected={m?.kind === "projected"} /></span>}
                    <Tile s={e.s} size={30} />
                    <span className="erow-id">
                      <b>{e.s}</b>
                      {name !== e.s && <span className="muted ex-name">{name}</span>}
                      {m?.kind === "differs" && <span className="erow-x" data-testid="ex-x" title="Our data feed and Nasdaq's calendar disagree on this report's date or time. Treat it as unconfirmed until we find the company's own announcement.">{m.label}</span>}
                      {m?.kind === "projected" && <span className="erow-proj" data-testid="ex-proj" title="Date not yet confirmed by the company: this is our data feed's projection, and it can move.">Projected date</span>}
                    </span>
                    <span className="ex-via muted small">{via.join(" + ")}</span>
                    <b className="ex-amt">{money(dollars)}</b>
                  </button>
                );
              })}
              {unplaced.map((h) => <UndatedRow key={h.s} s={h.s} dollars={h.v} />)}
              {!loading && !exposure.length && <p className="muted">None of your holdings has a dated report in the next two months.</p>}
              {unknown.length > 0 && <OutsideLines syms={unknown} today={today} to={to} partial={!!(data?.loadingDays?.length || data?.warming?.length || data?.warnings?.length)} />}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
