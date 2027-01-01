// Today, in 60 seconds — story cards for the Everyday investor. Tap / swipe / arrow keys to move.
// Her names first (watchlist, holdings, funds), then the biggest reports; the market's mood; the big
// economic event; a way into Hype Check. Every card shares as a 9:16 image.
import { useEffect, useMemo, useRef, useState } from "react";
import { statedSession } from "../lib/sessionText";
import type { CalendarResponse, EarningsEvent } from "../../shared/types";
import type { WeekReports } from "../../shared/plain";
import { InstallCoach, LensSwitch } from "../components/Everyday";
import { GradeBadge, Icon, Phase, Skeleton, Tile } from "../components/bits";
import { calendarPath, useApi, useCalendar, useMacro, useTicker } from "../lib/api";
import { estTagOf, heldVia, reitOf, rowCur, nameOf, UNIVERSE } from "../lib/data";
import { isRecapDay, recapLine, recapNote, recapWeek, reportedThisWeek, TONE_WORD, weekRecap, type RecapTone } from "../../shared/weekRecap";
import { addDays, nowMinNY, todayISO } from "../lib/dates";
import { currencyName, epsIn, isUsd, money } from "../lib/format";
import { moodPlain, movePlain, weekFromCalendar, whatTheyDo, whenPlain } from "../lib/plain";
import { BASE, navigate, setParam } from "../lib/router";
import { actions, useStore } from "../lib/store";
import { PopularChips } from "../components/PopularChips";
import { pickStories, withRecap, type Story } from "../lib/stories";

/** Share a story card as a 9:16 image: native share sheet with the file when possible, else download. */
export async function shareStory(kind: string, title: string, text: string, query = "") {
  const url = `${BASE}/og/story/${kind}.png${query}`;
  try {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], `metaphases-${kind.replace(/\W+/g, "-")}.png`, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
      await nav.share({ files: [file], title, text: `${text} ${location.origin}${BASE}/today` });
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {}
}

function ReportCard({ s, today }: { s: Extract<Story, { kind: "report" }>; today: string }) {
  const { holdings } = useStore();
  const { data } = useTicker(s.e.s);
  const name = data?.profile?.name ?? nameOf(s.e.s);
  const via = heldVia(s.e.s, holdings);
  const direct = holdings.find((h) => h.s === s.e.s);
  const mine = (direct?.v ?? 0) + via.reduce((a, v) => a + v.dollars, 0);
  const why = { owned: "You own this", watch: "On your watchlist", fund: `Inside your ${s.via}`, big: "One of the week's biggest" }[s.why];
  return (
    <>
      <span className="st-why">{why}</span>
      <div className="st-co"><Tile s={s.e.s} size={64} force="logo" /><div><h2>{name}</h2><span className="eyebrow">{s.e.s}</span></div></div>
      <p className="st-does">{whatTheyDo(name, data?.profile?.industry ?? UNIVERSE[s.e.s]?.ind, s.e.s)}</p>
      <p className="st-when">{s.e.c ? <Phase h="" size={26} projected /> : <Phase h={statedSession(s.e)} size={26} projected={!!s.e.xf} />} {s.e.c ? "Report date not confirmed yet" : <>Reports {whenPlain(s.e.d, statedSession(s.e), today)}{s.e.xf ? " (date unconfirmed)" : ""}</>}</p>
      <dl className="st-stats">
        <div><dt>Wall Street expects</dt><dd>{s.e.eE != null ? `${epsIn(s.e.eE, rowCur(s.e))} a share` : "—"}{s.e.eE != null && estTagOf(s.e.s) && <span className="muted small"> {estTagOf(s.e.s)}, not the figure it headlines</span>}{s.e.eE != null && !isUsd(rowCur(s.e)) && <span className="muted small"> in {currencyName(rowCur(s.e))}, not US dollars</span>}</dd></div>
        <div><dt>How much it moves</dt><dd>{data ? (data.expectedMove != null ? `±${data.expectedMove.toFixed(1)}%` : "—") : <Skeleton w={70} h={22} />}</dd></div>
        <div><dt>Quality grade</dt><dd>{data ? <GradeBadge g={data.compass.grade} /> : <Skeleton w={40} h={22} />}</dd></div>
      </dl>
      {data && <p className="st-line">{movePlain(data.expectedMove)}</p>}
      {mine > 0 && <p className="st-mine">About <b>{money(mine)}</b> of your money rides on this report.</p>}
      <button className="st-more" onClick={(e) => { e.stopPropagation(); setParam("t", s.e.s); }}>The full read →</button>
    </>
  );
}

const RECAP_CHIP: Record<RecapTone, string> = { beat: "chip res-beat", miss: "chip res-miss", mixed: "chip res-mixed", inline: "chip chip-inline", pending: "chip chip-nores", fx: "chip chip-nores", basis: "chip chip-nores", noest: "chip chip-nores" };

/** 0020: the week's reports, each with the calendar's own result chip. */
function RecapCard({ s }: { s: Extract<Story, { kind: "recap" }> }) {
  const { mine, rows } = s.r;
  return (
    <>
      <span className="st-why">{mine ? "Your week in earnings" : "The week in earnings"}</span>
      <h2>{mine ? <>Your companies <em>this week</em>.</> : <>The week's <em>biggest reports</em>.</>}</h2>
      {s.r.noneOfHers && <p className="st-line" data-testid="recap-none">None of your companies reported this week.</p>}
      <p className="st-line" data-testid="recap-line">{rows.length ? recapLine(rows) : mine ? "No reports this week." : "A quiet week: no reports from the companies we follow yet."}</p>
      {rows.length > 0 && (
        <ul className="st-recap">
          {rows.map((r) => <li key={r.s}><b>{r.s}</b><span className="st-recap-name">{nameOf(r.s)}</span><span className={RECAP_CHIP[r.tone]}>{TONE_WORD[r.tone]}</span></li>)}
        </ul>
      )}
      {rows.length > 0 && <p className="st-recap-note">{recapNote(rows)}</p>}
    </>
  );
}

function storyShare(s: Story, today: string, week: WeekReports | null): { kind: string; title: string; text: string; query?: string } | null {
  if (s.kind === "recap") return s.r.rows.length ? { kind: "recap", query: s.r.mine ? `?s=${s.r.rows.map((r) => r.s).join(",")}` : "", title: s.r.mine ? "My week in earnings" : "The week in earnings", text: `${s.r.mine ? "My companies this week" : "The week's biggest reports"}: ${recapLine(s.r.rows)}.` } : null;
  if (s.kind === "mood") return { kind: "mood", title: "The market's mood today", text: `${moodPlain(s.score, week).headline} — Market Mood ${s.score}/100.` };
  if (s.kind === "report") return { kind: `t/${s.e.s}`, title: s.e.c ? `${s.e.s}: report date not confirmed yet` : `${s.e.s} reports ${whenPlain(s.e.d, statedSession(s.e), today)}${s.e.xf ? " (date unconfirmed)" : ""}`, text: s.e.c ? `${nameOf(s.e.s)}'s report date isn't confirmed yet.` : `${nameOf(s.e.s)} reports ${whenPlain(s.e.d, statedSession(s.e), today)}${s.e.xf ? ", by Nasdaq's calendar (date unconfirmed)" : ""}.` };
  if (s.kind === "macro") return { kind: "week", title: s.m.name, text: `${s.m.name} ${whenPlain(s.m.date, "", today).replace(" (time not confirmed yet)", "")}.` };
  return null;
}

export default function TodayPage() {
  const { watch, holdings } = useStore();
  const today = todayISO();
  const from = today;
  const horizon = addDays(today, 9);
  const cal = useCalendar(from, horizon);
  const macro = useMacro();
  // 0020: Friday to Sunday, the week's reports so far (Monday through today).
  const recapOn = isRecapDay(today);
  const wk = recapWeek(today);
  const rc = useApi<CalendarResponse>(recapOn ? calendarPath(wk.from, wk.to) : null);
  const [i, setI] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { document.title = "Today, in 60 seconds · Metaphases"; }, []);

  const stories = useMemo(() => {
    if (!cal.data && !macro.data) return [];
    const picked = pickStories({
      events: (cal.data?.events ?? []) as EarningsEvent[], macro: macro.data, watch, holdings, today, horizon, nowMin: nowMinNY(),
      mcap: (s) => UNIVERSE[s]?.mc ?? 0, heldVia,
    });
    // A read with a failure or a day still loading isn't a week: no recap rather than a short or empty one (0026).
    const d = rc.data;
    if (!recapOn || !d || d.warnings?.length || d.loadingDays?.length) return picked;
    const evs = d.events as EarningsEvent[];
    const fund = reportedThisWeek(evs, today).map((e) => ({ s: e.s, v: heldVia(e.s, holdings).reduce((a, x) => a + x.dollars, 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).map((x) => x.s);
    const mine = [...holdings.map((h) => h.s), ...watch.map((w) => w.s), ...fund];
    return withRecap(picked, weekRecap(evs, mine, today, { reit: reitOf, cur: rowCur, mcap: (s) => UNIVERSE[s]?.mc ?? 0 }));
  }, [cal.data, macro.data, rc.data, watch, holdings, today, recapOn]);
  const n = stories.length;
  const go = (d: number) => setI((x) => Math.max(0, Math.min(n - 1, x + d)));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,[role=dialog]")) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); go(1); }
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); go(-1); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [n]);

  const s = stories[Math.min(i, n - 1)];
  // 0249: the calm line names this week's reports only when the calendar has some.
  const week = useMemo(() => weekFromCalendar(cal.data, today), [cal.data, today]);
  const sh = s ? storyShare(s, today, week) : null;
  const loading = (cal.loading || macro.loading) && !n;

  return (
    <div className="page today">
      <header className="today-head">
        <div>
          <span className="eyebrow">{new Date(today + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
          <h1 className="headline">Today, <em>in 60 seconds</em>.</h1>
        </div>
        <LensSwitch />
      </header>

      {loading ? (
        <div className="story"><Skeleton h={22} w="40%" /><Skeleton h={60} /><Skeleton h={200} /></div>
      ) : !n ? (
        <p className="empty-big">The market data is resting. Pull to refresh in a moment.</p>
      ) : (
        <>
          <div className="st-progress" role="tablist" aria-label="Stories">
            {stories.map((_, k) => <button key={k} role="tab" aria-selected={k === i} aria-label={`Story ${k + 1} of ${n}`} className={k < i ? "done" : k === i ? "on" : ""} onClick={() => setI(k)}><i /></button>)}
          </div>
          <article
            className={`story story-${s.kind}`}
            aria-live="polite"
            aria-label={`Story ${i + 1} of ${n}`}
            onClick={(e) => { if ((e.target as HTMLElement).closest("button,a,.chip-row")) return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); go(e.clientX - r.left < r.width / 3 ? -1 : 1); }}
            onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
            onTouchEnd={(e) => {
              const t0 = touch.current; touch.current = null; if (!t0) return;
              const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y;
              if (Math.max(Math.abs(dx), Math.abs(dy)) > 40) go(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : (dy < 0 ? 1 : -1));
            }}
          >
            {s.kind === "mood" && (() => { const p = moodPlain(s.score, week); return (
              <>
                <span className="st-why">The market's mood</span>
                <div className="st-big">{s.score}<small>/100</small></div>
                <span className="st-meter" aria-hidden><i style={{ left: `${s.score}%` }} /></span>
                <h2>{p.headline}.</h2>
                <p className="st-line">{p.line}</p>
              </>
            ); })()}
            {s.kind === "report" && <ReportCard s={s} today={today} />}
            {s.kind === "start" && (
              <>
                <span className="st-why">Make it yours</span>
                <h2>Add the companies <em>you own</em>.</h2>
                <p className="st-line">Star a company, or paste what you hold, and Today leads with your reports and how much of your money rides on each.</p>
                <button className="cta cta-primary st-cta" onClick={() => navigate("/compass")}>Add what I own</button>
                <PopularChips label="Or star one:" />
                <button className="cta cta-ghost st-cta" onClick={() => actions.loadSampleWatch()}>Try a sample watchlist</button>
              </>
            )}
            {s.kind === "macro" && (
              <>
                <span className="st-why">The big event this week</span>
                <h2 className="st-macro">{s.m.name}</h2>
                <p className="st-when">{whenPlain(s.m.date, "", today).replace(" (time not confirmed yet)", "")}</p>
                <p className="st-line">{s.m.blurb}</p>
              </>
            )}
            {s.kind === "recap" && <RecapCard s={s} />}
            {s.kind === "cta" && (
              <>
                <span className="st-why">That's today</span>
                <h2>Saw a stock on <em>socials</em>?</h2>
                <p className="st-line">Paste the post. We'll show what the company actually does, how wild it swings and the red flags — before you buy.</p>
                <button className="cta cta-primary st-cta" onClick={() => navigate("/check")}>Check a stock you saw on socials</button>
                <button className="cta cta-secondary st-cta" onClick={() => navigate("/")}>See the whole calendar</button>
              </>
            )}
            <footer className="st-foot">
              <span className="eyebrow">{i + 1} / {n} · tap or swipe</span>
              {sh && <button className="st-share" onClick={(e) => { e.stopPropagation(); shareStory(sh.kind, sh.title, sh.text, sh.query); }} aria-label="Share this card"><Icon name="share" size={14} /> Share</button>}
            </footer>
          </article>
          <div className="st-nav">
            <button className="btn btn-box sq" onClick={() => go(-1)} disabled={i === 0} aria-label="Previous story"><Icon name="left" /></button>
            <button className="btn btn-box sq" onClick={() => go(1)} disabled={i >= n - 1} aria-label="Next story"><Icon name="right" /></button>
          </div>
        </>
      )}
      <InstallCoach />
    </div>
  );
}
