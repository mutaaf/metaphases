import { epsVerdict, vsExpected } from "../../shared/compare";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { streetSegments } from "../../shared/streetBar";
import type { Factor, Reaction, TickerResponse } from "../../shared/types";
import { useTicker } from "../lib/api";
import { co, curOf, heldVia, nameOf, reitOf, ETF_ASOF } from "../lib/data";
import { daysBetween, fmtDay, fmtLong, todayISO } from "../lib/dates";
import { currencyName, eps, epsIn, isUsd, mcap, money, moneyIn, pct, rowEps } from "../lib/format";
import { actions, useStore } from "../lib/store";
import { BASE } from "../lib/router";
import { AiPreviewMount } from "./ai/mount";
import { useDialog } from "../lib/dialog";
import { IcsButtons, Peers, PriceChart, QuarterTrend } from "./Depth";
import { shortName, whatTheyDo } from "../lib/plain";
import { useWhy, WhyButton, WhyPanel } from "./Explain";
import type { ExplainCtx } from "../../shared/explain";
import { isEveryday, LensNote } from "./Everyday";
import { href, navigate } from "../lib/router";
import { quoteDay } from "../../shared/delisted";
import { closedDayReport } from "../../shared/reaction";
import { track } from "../lib/insights";
import { isDated } from "../../shared/pending";
import { figuresLate, historyTone, justResult, NOT_GRADED_WHY, recordHead, recordShort, surpriseCell } from "../../shared/reported";
import { glyphSession, nextTimeContested, shownSession } from "../../shared/contestedTime";
import { Bar, GradeBadge, Icon, Notice, Phase, PHASE_LABEL, share, Skeleton, Spark, Term, Tile } from "./bits";
import { sessionText } from "../lib/sessionText";
import { basisFootnote, noBarFootnote, surpriseWords, unprintedNotes } from "../../shared/basisWords";
import { periodText, quarterLabel } from "../../shared/quarterLabel";
import { basisNote } from "../../shared/epsBasis";
import { ESTIMATE_UNREACHED } from "../../shared/dateOverrides";
import { seedDay, seedNote } from "../../shared/estSnapshots";
const SESSION_WORDS: Record<string, string> = { bmo: "before the open", amc: "after the close", dmh: "during market hours", "": "at another time" };

/** 0039: a report that's out, said plainly before the next one. */
function JustReported({ j, today }: { j: NonNullable<TickerResponse["justReported"]>; today: string }) {
  // 0049: one EPS judgment everywhere; an actual on another basis from its estimate isn't a beat or a miss.
  const jv = epsVerdict({ eA: j.epsA, eE: j.epsE, nE: j.nE, nA: j.nA, reit: j.reit, ac: j.ac, same: j.same, ob: j.ob });
  // 0087: never a bare "—": an ungraded result says why.
  // 0190: still bare two trading days on: the figures weren't found, never "not in yet".
  const res = justResult(j, figuresLate(j.date, today));
  return (
    <section className="just-reported" aria-label={`Reported ${quarterLabel(j.quarter, j.periodEnd)}`}>
      <span className="eyebrow">Just reported · {quarterLabel(j.quarter, j.periodEnd)}</span>
      <h3>{j.date === today ? "Today" : fmtLong(j.date)}{j.session && <>, <Term k={j.session}>{PHASE_LABEL[j.session].toLowerCase()}</Term></>}</h3>
      <dl className="nc-stats">
        <div><dt>EPS</dt><dd data-testid="jr-eps">{epsIn(j.epsA, j.ac ?? j.currency)}</dd></div>
        <div><dt><Term k="consensus">{jv.via ? "Expected (Nasdaq)" : "Expected"}</Term>{!jv.via && j.estBasis && <> <Term k="gaapeps">({j.estBasis.est === "gaap" ? "GAAP" : "adjusted"})</Term></>}</dt><dd>{epsIn(jv.via ? jv.est : j.epsE, j.currency)}</dd></div>
        <div><dt><Term k="surprise">Result</Term></dt><dd className={`${res.tone}${/\d/.test(res.text) ? "" : " jr-word"}`} data-testid="jr-result">{res.why === NOT_GRADED_WHY ? <Term k="notgraded">{res.text}</Term> : res.text}</dd></div>
      </dl>
      {jv.act != null && <p className="muted small rx-basis" data-testid="jr-pair">{epsIn(j.epsA, j.currency)} is our data feed's figure. On the estimate's basis (Nasdaq's figures) it was {epsIn(jv.act, j.currency)} against {epsIn(jv.est, j.currency)}, and that's the result shown.</p>}
      {j.printed != null && j.epsA != null && <p className="muted small rx-basis" data-testid="jr-printed">{epsIn(j.epsA, j.currency)} excludes {j.excludes ?? "one-time items"}. The company's release says {epsIn(j.printed, j.currency)} a share; the estimate is set without those items, so {epsIn(j.epsA, j.currency)} is the figure judged.</p>}
      {res.why && <p className="muted small rx-basis" data-testid="jr-waiting">{res.why}</p>}
      {jv.fx && <p className="muted small rx-basis" data-testid="jr-currency">The result is in {currencyName(j.ac)} and the estimate in {currencyName(j.currency)}, so we don't call it a beat or a miss.</p>}
      {jv.v === "not-comparable" && !jv.fx && <p className="muted small rx-basis" data-testid="jr-basis"><Term k="epsbasis">EPS basis differs from the estimate</Term> (for example FFO or adjusted earnings against net income), so we don't call it a beat or a miss.</p>}
    </section>
  );
}

function FactorList({ factors }: { factors: Factor[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="factors">
      {factors.map((f) => (
        <li key={f.key} className={open === f.key ? "open" : ""}>
          <button className="factor-row" onClick={() => setOpen(open === f.key ? null : f.key)} aria-expanded={open === f.key}>
            <span className="f-label">{f.label}</span>
            <Bar value={f.score} tone={f.score == null ? "" : f.score >= 70 ? "good" : f.score >= 50 ? "ok" : "bad"} />
            <GradeBadge g={f.grade} size="sm" />
          </button>
          <p className="f-why">{f.why}</p>
          {open === f.key && (
            <dl className="f-inputs">
              {f.inputs.map((i) => (
                <div key={i.label}><dt>{i.term ? <Term k={i.term}>{i.label}</Term> : i.label}</dt><dd>{i.value}</dd></div>
              ))}
            </dl>
          )}
        </li>
      ))}
    </ul>
  );
}

function Reactions({ history, expected, usd, reit = false }: { history: Reaction[]; expected: number | null; usd: boolean; reit?: boolean }) {
  const rows = [...history].reverse();
  const max = Math.max(4, ...rows.map((r) => Math.abs(r.move ?? 0)));
  return (
    <div className="reactions">
      <div className="rx-chart" role="img" aria-label="Stock price reaction to recent reports">
        {expected != null && <><span className="rx-band" style={{ height: `${(expected / max) * 50}%`, bottom: "50%" }} /><span className="rx-band" style={{ height: `${(expected / max) * 50}%`, top: "50%" }} /></>}
        {rows.map((r) => {
          const tone = historyTone(r); // 0151: the same rule as the table and the record
          const h = r.move == null ? 0 : (Math.abs(r.move) / max) * 50;
          return (
            <div key={r.date} className="rx-col" title={`${periodText(r.period)}: ${r.move == null ? (r.session || closedDayReport(r.date) ? "no price data" : "report time unknown, so no move") : pct(r.move)} · EPS ${rowEps(r, r.epsA)} vs ${rowEps(r, r.epsE)}`}>
              <span className={`rx-bar ${r.move != null && r.move >= 0 ? "up" : "down"}`} style={{ height: `${h}%`, [r.move != null && r.move >= 0 ? "bottom" : "top"]: "50%" }} />
              <span className="rx-val">{r.move == null ? "—" : pct(r.move, 1)}</span>
              <span className={`rx-dot ${tone ? `res-${tone}` : ""}`} data-tone={tone ?? undefined} />
              <span className="rx-q">{periodText(r.period).replace(/(\w{3}) (\d{2})(\d{2})/, "$1 ’$3")}</span>
            </div>
          );
        })}
      </div>
      <table className="rx-table">
        <thead><tr><th>Reported</th><th><Term k="eps">EPS</Term> est → actual</th><th><Term k="surprise">Surprise</Term></th><th><Term k="reaction">Move</Term></th></tr></thead>
        <tbody>
          {history.map((r) => (
            <tr key={r.date}>
              <td><Phase h={r.session} size={10} /> {r.date.length === 10 ? `${new Date(r.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })} ’${r.date.slice(2, 4)}` : periodText(r.period)}</td>
              <td>{rowEps(r, r.epsE)} → <b title={r.printed != null ? `Excludes ${r.excludes ?? "one-time items"}. The company's release says ${rowEps(r, r.printed)} a share.` : undefined} data-testid={r.printed != null ? "rx-printed" : undefined}>{rowEps(r, r.epsA)}{r.printed != null && <sup>*</sup>}</b></td>
              <td data-tone={historyTone(r) ?? undefined} className={{ beat: "pos", miss: "neg", inline: "", none: "" }[historyTone(r) ?? "none"]}>{r.basis ? <span className="muted" title="The actual isn't on the same basis as the estimate">basis differs</span> : surpriseWords(r) ?? surpriseCell(r.surprisePct)}</td>
              <td className={r.move == null ? "" : r.move >= 0 ? "pos" : "neg"}>{pct(r.move)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* 0162: a graded figure the release doesn't print as such is footnoted where everyone can read it, not only in a title. */}
      {history.filter((r) => r.printed != null).map((r) => <p key={r.date} className="muted small rx-basis" data-testid="rx-printed-note">* {rowEps(r, r.epsA)} excludes {r.excludes ?? "one-time items"}; the company's release says {rowEps(r, r.printed)} a share, including them.</p>)}
      {/* 0195: a quarter the company prints no figure for reads "—" above; its reason is said where everyone can read it. */}
      {unprintedNotes(history, (r) => r.date.length === 10 ? `the ${new Date(r.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })} report` : periodText(r.period)).map((n) => <p key={n.key} className="muted small rx-basis" data-testid="rx-unprinted">{n.text}</p>)}
      {history.some((r) => r.why === "fx") && <p className="muted small rx-basis" data-testid="rx-fxbasis">"basis differs" on the older reports: Nasdaq's latest US-dollar result doesn't match the company's own, converted to dollars, so Nasdaq's older dollar figures aren't counted as beats or misses or in the beat record.</p>}
      {history.some((r) => r.basis && r.why !== "fx") && <p className="muted small rx-basis" data-testid="rx-epsbasis">"basis differs": <Term k="epsbasis">EPS basis differs from the estimate</Term> ({basisFootnote(reit)}), so that quarter isn't a beat or a miss and isn't in the beat record.</p>}
      {noBarFootnote(history) && <p className="muted small rx-basis" data-testid="rx-nobar">{noBarFootnote(history)}</p>}
      {history.some((r) => r.move == null && !r.session && r.date.length === 10 && !closedDayReport(r.date)) && <p className="muted small rx-basis" data-testid="rx-untimed">"—" means no feed says whether that report came before the open or after the close, so we don't guess which day it moved.</p>}
      <p className="muted small rx-basis">{usd && "Estimates use the calendar's consensus wherever we have it for that quarter. "}{history.some((r) => r.basis) && history.some((r) => !r.basis && r.epsA != null) ? "The other actuals" : "Actuals"} are usually <Term k="adjustedeps">adjusted EPS</Term>, the figure analysts forecast, so they can differ from the profit in the company's filings.</p>
    </div>
  );
}

function Street({ s }: { s: NonNullable<TickerResponse["street"]> }) {
  const t = s.buy + s.hold + s.sell || 1;
  const bar = useRef<HTMLDivElement>(null);
  // 0238: a segment too narrow for its label shows none (the sentence below has every number), never a clipped one.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const fit = () => {
      for (const seg of el.querySelectorAll<HTMLElement>("span")) {
        const label = seg.querySelector<HTMLElement>("b");
        if (!label) continue;
        seg.dataset.fit = "1";
        const cs = getComputedStyle(seg);
        const room = seg.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        seg.dataset.fit = label.getBoundingClientRect().width <= room ? "1" : "0";
      }
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => ro?.disconnect();
  }, [s.buy, s.hold, s.sell]);
  return (
    <div className="street">
      <div className="street-bar" ref={bar} aria-hidden="true">
        {streetSegments(s).map((g) => (
          <span key={g.key} className={`sb-${g.key}`} style={{ flex: g.n }} data-empty={g.n > 0 ? undefined : ""} title={g.n > 0 ? g.title : undefined}>{g.label && <b>{g.label}</b>}</span>
        ))}
      </div>
      <p className="muted small">
        {s.buy} buy · {s.hold} hold · {s.sell} sell across {t} analysts
        {s.buyPctChange3m != null && Math.abs(s.buyPctChange3m) >= 1 && <> — {s.buyPctChange3m > 0 ? "warming" : "cooling"} by {Math.abs(s.buyPctChange3m).toFixed(0)} pts over three months</>}.
      </p>
    </div>
  );
}


/** 0095: "November 24" never splits into "November / 24" on a narrow phone; the heading breaks after the comma at worst. */
const dayTogether = (d: string) => d.replace(/ (\d{1,2})$/, "\u00a0$1");
export function TickerSheet({ symbol, onClose }: { symbol: string; onClose: () => void }) {
  const { data, loading, error, retry } = useTicker(symbol);
  const { watch, holdings, prefs } = useStore();
  const everyday = isEveryday(prefs.lens);
  const [traderDetails, setTraderDetails] = useState(false);
  const showTrader = !everyday || traderDetails;
  const [copied, setCopied] = useState(false);
  const w = watch.find((x) => x.s === symbol);
  const c = co(symbol);
  const name = data?.profile?.name ?? nameOf(symbol);
  const estCur = data?.next?.currency ?? curOf(symbol);
  // Market value: a tracked company's comes from the universe, in dollars (0042). Finnhub's profile figure is
  // in the profiled listing's currency and its label can be wrong (SQM "USD" 15.1T pesos, BABA "CNY" in USD).
  const via = heldVia(symbol, holdings);
  const direct = holdings.find((h) => h.s === symbol);
  const today = todayISO();
  // 0007: the feed's projection (a Nasdaq disagreement has its own note and wins).
  // 0180: a same-day time contest on a projected date leaves the date a projection ("Around …").
  const proj = !!data?.next?.projected && (!data?.next?.nasdaq || (data.next.nasdaq.date === data.next.date && nextTimeContested(data.next))) && !data?.next?.closed;
  // 0062: same date, different sessions on the two calendars: headline neither session as fact.
  const contested = nextTimeContested(data?.next);
  const sheetRef = useRef<HTMLElement>(null);
  useDialog(sheetRef, onClose, { initialFocus: "self" });

  // Box Office: tickers are public, so the symbol is fine; the lens says which reader opened it.
  useEffect(() => { track("ticker_view", { ticker: symbol, lens: everyday ? "everyday" : "trader" }); }, [symbol]);
  useEffect(() => {
    const prev = document.title;
    document.title = `${symbol} earnings: the full read · Metaphases`;
    return () => { document.title = prev; };
  }, [symbol]);

  const up = (data?.quote?.changePct ?? 0) >= 0;
  const nextIn = isDated(data?.next) ? daysBetween(today, data.next.date) : null;
  const just = data?.justReported;
  const due = data?.next?.status === "results-pending";
  // 0083: the feed's day passed with no figures, and Nasdaq's calendar couldn't be compared yet.
  const checking = data?.next?.status === "checking";
  // 0078: the feed's day has come but Nasdaq lists another and we have no company announcement: not a report day.
  const dayContested = !!data?.next?.nasdaq && data.next.nasdaq.date !== data.next.date && !due && !data.next.overdue && !data.next.closed && data.next.date <= today;
  const shareText = just
    ? `${name} reported Q${just.quarter}${just.epsA != null ? `: ${epsIn(just.epsA, just.ac ?? just.currency)} a share${just.epsE != null ? vsExpected(just, (v) => epsIn(v, just.currency), (v) => `${epsIn(v, just.currency)}${just.estBasis ? (just.estBasis.est === "gaap" ? " GAAP" : " adjusted") : ""}`) : ""}` : ""}.`
    : due ? `${name}'s Q${data!.next!.quarter} results were expected; none are in yet.`
    : checking ? `${name}: no Q${data!.next!.quarter} figures yet, and the report date is still being checked.`
    : data?.next?.undated ? `${name}: Q${data.next.quarter} report date not found yet${data.next.around ? ` (usually ${data.next.around})` : ""} — earnings track record, quality grade and setup.`
    : data?.next?.closed || data?.next?.overdue
    ? `${name}: report date not confirmed yet — earnings track record, quality grade and setup.`
    : dayContested
    ? `${name}: report date unconfirmed (our data feed said ${fmtDay(data!.next!.date)}; Nasdaq lists ${fmtDay(data!.next!.nasdaq!.date)}) — ${data!.beatRate ? recordShort(data!.beatRate) : "see the setup"}.`
    : data?.next
    ? `${name} reports ${nextIn === 0 ? "today" : nextIn === 1 ? "tomorrow" : `in ${nextIn} days`}${data.next.feedDay ? " (date unconfirmed)" : data.next.nasdaq ? (data.next.nasdaq.date === data.next.date ? " (time unconfirmed)" : " (date unconfirmed)") : ""} — ${data.beatRate ? recordShort(data.beatRate) : "see the setup"}${data.expectedMove ? `, typical move ±${data.expectedMove.toFixed(1)}%` : ""}.`
    : `${name}: earnings track record, quality grade and setup.`;
  // 0073: the worker's figure once the sheet loads (a tracked cap scaled to the last close); the universe's until then.
  const capText = data?.profile ? (data.profile.marketCap ? moneyIn(data.profile.marketCap * 1e6, data.profile.currency) : "") : c && c.mc > 0 ? mcap(c.mc) : "";
  // The chart's last bar is today's price while the market is open, so today's figure isn't called a close.
  const capAt = data?.profile?.capAt;
  const capTitle = !capAt ? "Market value" : capAt === todayISO() ? `Market value at today's prices (${fmtDay(capAt)})` : `Market value at the ${fmtDay(capAt)} close`;
  // 0019: "Explain like I'm new" (Everyday lens): the words behind each "?".
  const whyNext = useWhy();
  const whyQ = useWhy();
  const whyCtx: ExplainCtx = {
    name: shortName(name),
    eps: data?.next && !data.next.epsBasis ? epsIn(data.next.epsE, estCur) : null,
    reit: !!data?.next?.epsBasis,
    fromNasdaq: data?.next?.estFrom === "nasdaq",
    epsBasis: data?.next?.estBasis && !data.next.epsBasis ? data.next.estBasis.est : null,
    revenue: data?.next ? moneyIn(data.next.revE, estCur) : null,
    move: data?.expectedMove ?? null,
    grade: data?.compass.grade ?? null,
    // Only the checks that were scored make the grade (a null score is left out of the average).
    factors: data?.compass.factors.filter((f) => f.score != null).map((f) => f.label) ?? [],
    factorsBelow: true,
    foreign: !isUsd(estCur),
  };
  const doShare = () => share(`${symbol} on Metaphases`, shareText, `${location.origin}${BASE}/t/${symbol}`, () => { setCopied(true); setTimeout(() => setCopied(false), 1800); });

  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="drawer sheet" ref={sheetRef} tabIndex={-1} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${name} earnings`}>
        <header className="sheet-head">
          <Tile s={symbol} size={56} force="logo" />
          <div className="sheet-id">
            <span className="eyebrow">{symbol} · {data?.profile?.industry || c?.sec || "—"}{capText ? <span className="sheet-cap" title={capTitle}>{` · ${capText}`}</span> : null}</span>
            <h2>{name}</h2>
            {everyday && <p className="sheet-does">{whatTheyDo(name, data?.profile?.industry ?? c?.ind, symbol)}</p>}
            {data?.quote ? (
              data.quote.stale
                // 0224: a last trade days or weeks old (or a company that stopped trading) is never shown as today's move.
                ? <span className="quote" data-testid="quote-last"><b>${data.quote.price.toFixed(2)}</b> <span className="muted small">Last trade {fmtDay(quoteDay(data.quote.asOf))}</span></span>
                : <span className="quote"><b>${data.quote.price.toFixed(2)}</b> <span className={up ? "pos" : "neg"}>{pct(data.quote.changePct, 2)}</span> <Spark data={data.spark} w={90} h={22} /></span>
            ) : loading ? <Skeleton w={160} h={18} /> : null}
          </div>
          <div className="sheet-actions">
            <button className={`btn btn-box ${w ? "on" : ""}`} onClick={() => actions.toggleWatch(symbol)} aria-pressed={!!w}><Icon name="star" size={14} /> {w ? "Watching" : "Watch"}</button>
            {data?.next && !data.next.overdue && !data.next.undated && !due && !checking && <IcsButtons symbols={[symbol]} compact />}
            <button className="btn btn-box sq" onClick={doShare} aria-label={`Share ${symbol}'s read`}><Icon name="share" size={14} /></button>
            <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
        </header>
        {copied && <div className="toast">Link copied — it unfurls with {symbol}'s next report.</div>}
        {error && <Notice tone="error">{error} <button className="link" onClick={retry}>Try again</button></Notice>}

        {loading && !data ? (
          <div className="sheet-body">{[90, 140, 200, 160].map((h, i) => <Skeleton key={i} h={h} />)}</div>
        ) : data && (
          <div className="sheet-body">
            <LensNote />
            {data.warnings.length > 0 && <Notice tone="warn">Partial picture: {data.warnings.join(" ")}</Notice>}

            {just && <JustReported j={just} today={today} />}

            {data.next && (
              <section className="next-card">
                <div className="nc-phase"><Phase {...glyphSession(data.next)} size={44} projected={proj || !!data.next.feedDay} /></div>
                <div>
                  <span className="eyebrow">{due || checking ? "This report" : "Next report"} · {quarterLabel(data.next.quarter, data.next.periodEnd)}</span>
                  <h3>{checking ? "Date being checked" : data.next.undated ? "Date not found yet" : data.next.closed || data.next.overdue || dayContested ? "Date not confirmed" : proj ? `Around ${dayTogether(fmtLong(data.next.date))}` : dayTogether(fmtLong(data.next.date))}</h3>
                  {data.next.closed && <span className="muted nc-closed">The data feed projects {fmtLong(data.next.date)}, but markets are closed that day ({data.next.closed}).</span>}
                  {data.next.overdue && <span className="muted nc-closed">{data.next.date ? `The data feed expected it on ${fmtLong(data.next.date)}, and there are no results yet.` : "The data feed has no date for this quarter yet, and there are no results yet."} The new date isn't confirmed.</span>}
                  {data.next.undated && <span className="muted nc-closed" data-testid="nc-undated">{data.next.lastYear ? `${name} reported this quarter last year on ${fmtLong(data.next.lastYear)}, so it's usually out ${data.next.around}. ` : ""}We haven't found this year's date yet. {data.next.early ? "Our data feed projects a day weeks before that, and we haven't found a company announcement of the date, so we don't show that day." : data.next.feedless ? "Our data feed has no date for it yet, and we haven't found the company's announcement." : "Our data feed skips ahead to the quarter after it, so we don't show that date."}</span>}
                  {due && <span className="muted nc-closed">Results were expected {shownSession(data.next) ? `${PHASE_LABEL[shownSession(data.next)].toLowerCase()} ` : ""}{data.next.date === today ? "today" : `on ${fmtLong(data.next.date)}`}. None are in our data yet.</span>}
                  {checking && <span className="muted nc-closed" data-testid="nc-checking">Our data feed put it on {fmtLong(data.next.date)}{data.next.session ? `, ${PHASE_LABEL[data.next.session].toLowerCase()}` : ""}, and no results are in our data yet. We're still comparing that date with <Term k="xcheck">Nasdaq's calendar</Term>, so it may not have been the report day.</span>}
                  {dayContested && <span className="muted nc-closed" data-testid="nc-contested">Our data feed put it on {fmtLong(data.next.date)}{data.next.session ? `, ${PHASE_LABEL[data.next.session].toLowerCase()}` : ""}, and no results are in our data yet.</span>}
                  {!data.next.overdue && !data.next.undated && !due && !checking && !dayContested && <span className="muted" data-testid="nc-session">{contested ? <Term k="xcheck">Time unconfirmed</Term> : !data.next.session && data.next.usual ? <Term k="usualtime">Time not announced · usually {SESSION_WORDS[data.next.usual]}</Term> : <Term k={data.next.session || "bmo"}>{sessionText(data.next.session, data.next.feedDay ? undefined : data.next.hs)}</Term>}{proj && data.next.session && !contested && data.next.hs !== "h" ? " (projected)" : ""}{data.next.feedDay && data.next.session ? " (unconfirmed)" : ""}{nextIn != null && nextIn >= 0 && !dayContested && <span className="nc-in"><span className="nc-sep"> · </span>{nextIn === 0 ? "today" : nextIn === 1 ? "tomorrow" : `in ${nextIn} days`}</span>}</span>}
                  {data.next.nasdaq && !data.next.overdue && !due && <span className="muted nc-xcheck small" data-testid="nc-xcheck"><Term k="xcheck">Two calendars disagree.</Term> {contested
                    ? `Our data feed lists it ${SESSION_WORDS[data.next.session]}; Nasdaq's calendar, ${SESSION_WORDS[data.next.nasdaq.session]}.${data.moveSession?.session === "bmo" || data.moveSession?.session === "amc" ? data.moveSession.filed ? ` Its own filings put its recent results out ${SESSION_WORDS[data.moveSession.session]}.` : ` Past moves point to ${SESSION_WORDS[data.moveSession.session]}.` : ""}`
                    : data.next.nasdaq.date === data.next.date
                    ? `Nasdaq's calendar lists it ${data.next.nasdaq.session ? PHASE_LABEL[data.next.nasdaq.session].toLowerCase() : "at another time"} that day.`
                    : `Nasdaq's calendar lists it on ${fmtLong(data.next.nasdaq.date)}${data.next.nasdaq.session ? `, ${PHASE_LABEL[data.next.nasdaq.session].toLowerCase()}` : ""}.`} Treat the {data.next.nasdaq.date === data.next.date ? "time" : "date"} as unconfirmed until we find the company's own announcement.</span>}
                  {data.next.feedDay && !data.next.overdue && !due && !checking && <span className="muted nc-xcheck small" data-testid="nc-xcheck"><Term k="xcheck">Two calendars disagree.</Term> This is Nasdaq's calendar's day and time. Our data feed projects {fmtLong(data.next.feedDay)}, with no time. Treat the date as unconfirmed until we find the company's own announcement.</span>}
                  {data.next.hs === "n" && data.next.session && !data.next.nasdaq && !data.next.feedDay && !data.next.feedSession && !proj && !data.next.overdue && !due && !checking && <span className="muted nc-expected small" data-testid="nc-expected">{data.next.confirmed ? "The date is the company's; the time is from Nasdaq's calendar, since the company's notice we found doesn't give one." : "The time is from Nasdaq's calendar; our data feed left it blank and we haven't found a company announcement yet."}</span>}
                  {data.next.feedSession && data.next.session && !data.next.overdue && !due && !checking && <span className="muted nc-expected small" data-testid="nc-feed-session">The time is from Nasdaq's calendar, and {data.next.leadFiled ? "the company's own filings put its recent results out at that time too" : "the stock's moves after its recent reports all fit it"}. Our data feed says {SESSION_WORDS[data.next.feedSession]}; we haven't found a company announcement yet.</span>}
                  {proj && data.next.unchecked && !data.next.overdue && !due && !checking && <span className="muted nc-projected small" data-testid="nc-unchecked">The time is still being checked against <Term k="xcheck">Nasdaq's calendar</Term>.</span>}
                  {proj && !data.next.unchecked && !data.next.overdue && !due && !checking && <span className="muted nc-projected small" data-testid="nc-projected"><Term k="unconfirmed">Date not yet confirmed by the company.</Term> {data.next.hs === "h" && data.next.session ? <>The date shown is our data feed's projection; the time is when the company has usually reported. Both can move once we find the company's own announcement.</> : <>The {shownSession(data.next) && !data.next.feedSession ? "date and time shown are" : "date shown is"} our data feed's projection and can move once we find the company's own announcement.</>}</span>}
                  {data.next.call && !data.next.overdue && !due && !checking && <span className="muted nc-call small" data-testid="nc-call">Earnings call {data.next.call}, per the company's notice</span>}
                  {data.next.confirmed && <span className="nc-confirmed small"><Term k="companydate">Confirmed by the company</Term> · <a href={data.next.confirmed} target="_blank" rel="noopener noreferrer">source</a></span>}
                </div>
                <dl className="nc-stats">
                  <div><dt><Term k="consensus">{data.next.estFrom === "nasdaq" ? "EPS est (Nasdaq)" : data.next.estFrom === "seed" && data.next.estAsOf ? `EPS est (${seedDay(data.next.estAsOf)})` : "EPS est"}</Term>{data.next.estBasis && !data.next.epsBasis && <> <Term k="gaapeps">({data.next.estBasis.est === "gaap" ? "GAAP" : "adjusted"})</Term></>}</dt><dd>{data.next.epsBasis ? "—" : epsIn(data.next.epsE, estCur)}{everyday && <WhyButton why={whyNext} field="eps" />}</dd></div>
                  <div><dt><Term k="revenue">Revenue est</Term></dt><dd>{moneyIn(data.next.revE, estCur)}{everyday && <WhyButton why={whyNext} field="revenue" />}</dd></div>
                  <div><dt><Term k="expectedmove">Typical move</Term></dt><dd>{data.expectedMove != null ? `±${data.expectedMove.toFixed(1)}%` : "—"}{everyday && <WhyButton why={whyNext} field="move" />}</dd></div>
                </dl>
                {everyday && <WhyPanel why={whyNext} fields={["eps", "revenue", "move"]} ctx={whyCtx} data={data} />}
                {data.moveSession && data.history.length > 0 && <p className="nc-cur muted small" data-testid="nc-movesession">{data.moveSession.session
                  ? data.moveSession.filed ? `Because the two calendars disagree on the time, the typical move is measured on the day the company's own filings say its recent results came out: ${data.moveSession.session === "bmo" ? "the report day itself (results out before the open)" : "the day after (results out after the close)"}.`
                  : `Because the two calendars disagree on the time, the typical move is measured on the day this stock has usually moved after a report: ${data.moveSession.session === "bmo" ? "the report day itself (as for a report before the open)" : "the day after (as for a report after the close)"}.`
                  : "Because the two calendars disagree on the time, and the stock's past moves don't settle it, we can't tell which day the market reacted, so past moves show “—”."}</p>}
                {data.next.estMissing === "unreached" && data.next.epsE == null && <p className="nc-cur muted small" data-testid="nc-est-unreached">{ESTIMATE_UNREACHED}</p>}
                {data.next.estFrom === "seed" && data.next.estAsOf && <p className="nc-cur muted small" data-testid="nc-est-seed">{seedNote(data.next.estAsOf, data.next.estMissing === "unreached")}</p>}
                {data.next.estBasis && !data.next.epsBasis && data.next.epsE != null && <p className="nc-cur muted small" data-testid="nc-est-basis">{basisNote(name, { estimate: data.next.estBasis.est, headline: data.next.estBasis.headline })}</p>}
                {data.next.epsBasis && <p className="nc-cur muted small" data-testid="nc-ffo">This <Term k="reit">REIT</Term>'s recent results came in on a different measure from the feed's estimate (usually funds from operations, FFO, against net income a share), so we don't show the estimate as the bar.</p>}
                {!isUsd(estCur) && <p className="nc-cur muted small" data-testid="nc-currency">Estimates are in <Term k="reportingcurrency">{currencyName(estCur)}</Term>, not US dollars, and so are the quarterly figures from its filings. {data.history.some((h) => h.cur)
                  ? <>In the reaction table below, the latest report is in {currencyName(estCur)}, the same figures as the calendar; older reports and every price move are in US dollars.</>
                  : <>The reaction table below is in US dollars.</>}</p>}
                {isUsd(estCur) && data.next.reportCurrency && <p className="nc-cur muted small" data-testid="nc-reportcurrency">Estimates are in US dollars, but the company reports in <Term k="reportingcurrency">{currencyName(data.next.reportCurrency)}</Term>, and so are the quarterly figures from its filings. Our data feed's results come in {currencyName(data.next.reportCurrency)} too, so they're never set against a dollar estimate; the reaction table uses Nasdaq's US-dollar figures.</p>}
              </section>
            )}

            {!data.next && data.gone && (
              <section className="next-card" data-testid="nc-gone">
                <div className="nc-phase"><Phase h="" size={44} projected /></div>
                <div>
                  <span className="eyebrow">Next report</span>
                  <h3>{data.gone.to ? `Now trades as ${data.gone.to}` : "No longer trading"}</h3>
                  <span className="muted nc-closed">{data.gone.note}</span>
                  {data.gone.to && <span className="nc-confirmed small"><a href={href(`/t/${data.gone.to}`)} onClick={(e) => { e.preventDefault(); navigate(`/t/${data.gone!.to}`); }}>Open {data.gone.to}</a></span>}
                </div>
              </section>
            )}

            {!data.next && !data.gone && data.fiscal && (
              <section className="next-card" data-testid="nc-fiscal">
                <div className="nc-phase"><Phase h="" size={44} projected /></div>
                <div>
                  <span className="eyebrow">Next report</span>
                  <h3>Date not announced</h3>
                  <span className="muted nc-closed">{data.fiscal.note}</span>
                  {data.fiscal.source && <span className="nc-confirmed small"><a href={data.fiscal.source} target="_blank" rel="noopener noreferrer">The filing</a></span>}
                </div>
              </section>
            )}

            {!just && !due && !checking && data.next && <AiPreviewMount data={data} />}

            {data.read.length > 0 && (
              <section className="read">
                <h4 className="eyebrow">The read</h4>
                <ul>{data.read.filter((r) => showTrader || !/\bRSI\b/.test(r)).map((r) => <li key={r}>{r}</li>)}</ul>
              </section>
            )}

            {data.chart && (
              <section className="card">
                <h4 className="eyebrow">The past year, report by report</h4>
                <PriceChart data={data} />
              </section>
            )}

            {isDated(data.next) && <Peers symbol={symbol} date={data.next.date} />}

            {everyday && !direct && via.length === 0 && (
              <section className="owned owned-none">
                <h4 className="eyebrow">Does this affect me?</h4>
                <p>Not that we can see. If you own index funds, it might — <button className="link" onClick={() => { onClose(); navigate("/compass"); }}>add what you own in My Money</button> and we'll check every fund for you.</p>
              </section>
            )}

            {(direct || via.length > 0) && (
              <section className="owned">
                <h4 className="eyebrow">{everyday ? "Does this affect me? Yes —" : <Term k="lookthrough">You already own this</Term>}</h4>
                <p>
                  {direct && <>Directly: <b>{money(direct.v)}</b>. </>}
                  {via.length > 0 && <>Through your funds: {via.map((v, i) => <span key={v.etf}>{i ? ", " : ""}<b>{v.etf}</b> ({v.weight.toFixed(1)}% ≈ {money(v.dollars)})</span>)}.</>}
                  {" "}About <b>{money((direct?.v ?? 0) + via.reduce((a, v) => a + v.dollars, 0))}</b> of your money rides on this report.
                </p>
                <span className="muted small">Fund holdings as of {ETF_ASOF} (top 10 per fund).</span>
              </section>
            )}

            <div className={`grade-pair ${showTrader ? "" : "single"}`}>
              {showTrader && <section className="grade-card">
                <header>
                  <div><h4 className="eyebrow"><Term k="setup">Setup into the print</Term></h4><span className="muted small">{data.setup.trend}</span></div>
                  <GradeBadge g={data.setup.grade} size="lg" />
                </header>
                {data.setup.factors.length ? <FactorList factors={data.setup.factors} /> : <p className="muted">{data.gone?.day ? "It no longer trades, so there's no setup into a report." : "Not enough price history."}</p>}
              </section>}
              <section className="grade-card">
                <header>
                  <div><h4 className="eyebrow"><Term k="compass">Compass quality</Term></h4><span className="muted small">As a long-term holding</span></div>
                  <span className="grade-why"><GradeBadge g={data.compass.grade} size="lg" />{everyday && <WhyButton why={whyQ} field="quality" />}</span>
                </header>
                {everyday && <WhyPanel why={whyQ} fields={["quality"]} ctx={whyCtx} data={data} />}
                {data.compass.factors.length ? <FactorList factors={data.compass.factors} /> : <p className="muted">Fundamentals unavailable for this company.</p>}
              </section>
            </div>

            {everyday && (
              <button className="link-quiet trader-toggle" onClick={() => setTraderDetails((x) => !x)} aria-expanded={traderDetails}>
                {traderDetails ? "Hide trader details" : "Show trader details (setup grade, RSI, volatility)"}
              </button>
            )}

            {data.history.length > 0 && (
              <section className="card">
                <h4 className="eyebrow">How it's reacted · {data.beatRate ? recordHead(data.beatRate) : "recent reports"}</h4>
                <Reactions history={data.history} expected={data.expectedMove} usd={isUsd(estCur)} reit={reitOf(data.symbol) || data.next?.epsBasis === "ffo"} />
              </section>
            )}

            <QuarterTrend quarters={data.quarters ?? []} history={data.history} cur={data.next?.reportCurrency ?? estCur} />

            {data.street && (
              <section className="card">
                <h4 className="eyebrow"><Term k="street">Street view</Term></h4>
                <Street s={data.street} />
              </section>
            )}

            {w && (
              <section className="card watch-edit">
                <h4 className="eyebrow">Your watchlist notes</h4>
                <label>Buy below <input inputMode="decimal" placeholder="$" defaultValue={w.buy ?? ""} onBlur={(e) => actions.updateWatch(symbol, { buy: parseFloat(e.target.value) || undefined })} /></label>
                {w.buy && data.quote && <span className={data.quote.price <= w.buy ? "pos" : "muted"}>{data.quote.price <= w.buy ? "At or below your buy price." : `${(((data.quote.price - w.buy) / w.buy) * 100).toFixed(1)}% above your buy price.`}</span>}
                <textarea placeholder="Why you're watching…" defaultValue={w.note ?? ""} onBlur={(e) => actions.updateWatch(symbol, { note: e.target.value })} />
              </section>
            )}

            <section className="sheet-cta" aria-label="Next steps">
              <div>
                <b>{w ? `${symbol} is on your watchlist.` : `Keep ${symbol} in your orbit.`}</b>
                <span className="muted small">{w ? "Its report shows up on your watchlist and in the My watchlist filter." : "Star it to track the report, the setup and your buy price."}</span>
              </div>
              <div className="cta-row">
                {w
                  ? <button className="cta cta-secondary" onClick={() => actions.toggleWatch(symbol)} aria-pressed={true}><Icon name="star" size={14} /> On your watchlist</button>
                  : <button className="cta cta-primary" onClick={() => actions.toggleWatch(symbol)} aria-pressed={false}><Icon name="star" size={14} /> Add to watchlist</button>}
                <button className={`cta ${w ? "cta-primary" : "cta-secondary"}`} onClick={doShare}><Icon name="share" size={14} /> Share this read</button>
              </div>
            </section>

            <footer className="sheet-foot muted small">
              Grades are rules-based and explained, never a recommendation. Data: Finnhub, Nasdaq, Yahoo Finance.
              {data.profile?.web && <> · <a href={data.profile.web} target="_blank" rel="noreferrer">{new URL(data.profile.web).hostname.replace("www.", "")}</a></>}
            </footer>
          </div>
        )}
      </aside>
    </div>
  );
}
