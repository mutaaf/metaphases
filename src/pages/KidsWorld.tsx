// Market World (0037): the Moon Club map on the web. Seven lands, one stop at a time; stars per stop; fog on
// lands not reached yet; Luna's rocket on the stop to play next. The rules are shared/kidsWorld.ts (a port of the
// app's World.swift). Lessons, quests and Guess the Report Card open their own pages; the Captain's Quiz boss is
// played here. The chart games and the Chart Time Machine are app-only for now (say so, never a broken stop).
import { useEffect, useMemo, useRef, useState } from "react";
import type { PackNode, PackRegion } from "../../shared/kidsPacks";
import { CORE_PACK } from "../../shared/kidsContent";
import { CHAPTERS, chaptersDone } from "../../shared/kidsQuestContent";
import {
  bossOf, conquered, current, isBoss, isOptional, nodeOpen, optionOrder, points as worldPoints, regionOpen, regions, reviewChecks, stars, starsFor, totalStars,
  WORLD_COPY, worldContent, type WorldState,
} from "../../shared/kidsWorld";
import { kids, useKids, type KidsState } from "../lib/kidsStore";
import { navigate } from "../lib/router";

export const WORLD = worldContent(CORE_PACK, CHAPTERS.map((c) => c.id));
export const worldStateOf = (st: KidsState): WorldState => ({ lessons: st.lessons, questDone: st.questDone, chapters: chaptersDone(st.quest, st.questDone), guesses: st.guesses, stars: st.stars ?? {} });
/** Map points (5 per star on games and bosses), added to the web's points like the app does. */
export const mapPoints = (st: KidsState) => worldPoints(worldStateOf(st), WORLD);

const Stars = ({ n }: { n: number }) => (
  <span className="k-stars" role="img" aria-label={`${n} of 3 stars`}>{[0, 1, 2].map((i) => <span key={i} className={i < n ? "on" : ""} aria-hidden>★</span>)}</span>
);

/** Where a stop's Play button goes, or null when the stop isn't playable on the web. */
function playPath(n: PackNode, r: PackRegion, st: KidsState): string | null {
  switch (n.kind) {
    case "unit": {
      const ls = WORLD.lessons.filter((l) => l.unit === n.ref && !(l.track && WORLD.optionalTracks.includes(l.track)));
      const next = ls.find((l) => !st.lessons.includes(l.id)) ?? ls[0];
      return next ? `/kids/school/${next.id}` : null;
    }
    case "lesson": return `/kids/school/${n.ref}`;
    case "quest": return n.ref === "lemonade" ? "/kids/start" : `/kids/start?chapter=${n.ref}`;
    case "guess": return "/kids/guess";
    case "review": return `/kids/world/boss/${r.id}`;
    default: return null;
  }
}

const KIND_LINE: Partial<Record<PackNode["kind"], string>> = {
  unit: "A trail of one-minute lessons. Finish them all for three stars.",
  lesson: "One short lesson. Finish it for three stars.",
  quest: "A quest with Luna. Finish it for three stars.",
  guess: "Guess a real report card. Three right guesses earn three stars.",
  review: WORLD_COPY.boss,
  practice: WORLD_COPY.practice,
};

function Trail({ r, open, st, ws, rocket }: { r: PackRegion; open: boolean; st: KidsState; ws: WorldState; rocket: number | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const n = r.nodes.length;
  // A winding path: stops zig-zag left, middle, right, middle… Drawn in SVG behind the stop buttons.
  const xs = r.nodes.map((_, i) => [18, 50, 82, 50][i % 4]);
  const rowH = 112, h = n * rowH;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (picked) panel.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [picked]);
  const d = xs.map((x, i) => `${i ? "L" : "M"}${x} ${i * rowH + rowH / 2}`).join(" ");
  const sel = r.nodes.find((x) => x.id === picked);
  return (
    <>
      <div className="k-trail" style={{ height: h }}>
        <svg className="k-trail-path" viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" aria-hidden>
          <path d={d} fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        {r.nodes.map((node, i) => {
          const s = stars(node, ws, WORLD), can = nodeOpen(node, r, open, ws, WORLD), here = rocket === i;
          const label = `${node.title}: ${can ? `${s} of 3 stars` : "locked"}${isBoss(node) ? ", the boss" : ""}${isOptional(node) ? ", extra practice" : ""}${here ? ". Luna's rocket is here" : ""}`;
          return (
            <button
              key={node.id} className={`k-stop-node${can ? "" : " locked"}${isBoss(node) ? " boss" : ""}${isOptional(node) ? " extra" : ""}${here ? " here" : ""}${picked === node.id ? " on" : ""}`}
              style={{ left: `${xs[i]}%`, top: i * rowH + rowH / 2 }} aria-label={label} aria-expanded={picked === node.id} disabled={!open}
              onClick={() => setPicked(picked === node.id ? null : node.id)}
            >
              <span className="k-stop-art" aria-hidden>{can ? node.art : "🔒"}{here && <span className="k-rocket">🚀</span>}</span>
              <span className="k-stop-t" aria-hidden>{node.title}</span>
              {can && !isOptional(node) && <span aria-hidden className="k-stop-stars">{"★".repeat(s)}{"☆".repeat(3 - s)}</span>}
            </button>
          );
        })}
      </div>
      {sel && (() => {
        const can = nodeOpen(sel, r, open, ws, WORLD), to = playPath(sel, r, st);
        const line = !can ? WORLD_COPY.lockedStop : KIND_LINE[sel.kind] ?? WORLD_COPY.games;
        return (
          <div className="k-stop" ref={panel} role="region" aria-label={sel.title}>
            <span className="k-stop-big" aria-hidden>{sel.art}</span>
            <div>
              <b>{sel.title}</b>
              <p>{line}</p>
              {can && to && <button className="k-btn k-btn-primary" onClick={() => navigate(to)}>Play {sel.art}</button>}
            </div>
          </div>
        );
      })()}
    </>
  );
}

export function WorldPage() {
  const st = useKids();
  const ws = worldStateOf(st);
  const rs = useMemo(() => regions(WORLD), []);
  const at = current(rs, ws, WORLD);
  const total = totalStars(ws, WORLD);
  return (
    <div className="k-page k-world">
      <header className="k-hero">
        <span className="k-hero-emoji" aria-hidden>🗺️</span>
        <div><span className="k-eyebrow">{total.have} of {total.of} stars</span><h1>Market <em>World</em></h1></div>
      </header>
      <p className="k-world-intro">{WORLD_COPY.intro}</p>
      {rs.map((r, ri) => {
        const open = regionOpen(ri, rs, ws, WORLD), won = conquered(r, ws, WORLD);
        const have = r.nodes.filter((x) => !isOptional(x)).reduce((a, x) => a + stars(x, ws, WORLD), 0), of = r.nodes.filter((x) => !isOptional(x)).length * 3;
        return (
          <section key={r.id} className={`k-region hue-${r.hue}${open ? "" : " fog"}${won ? " conquered" : ""}`} aria-label={r.name}>
            <header className="k-region-head">
              <span className="k-region-art" aria-hidden>{r.art}</span>
              <div><h2>{r.name}</h2><span className="k-small">{r.blurb}</span></div>
              <span className="k-region-count" aria-label={open ? `${have} of ${of} stars${won ? ", flag planted" : ""}` : "Covered in fog"}>{won ? "🚩" : open ? `${have}/${of}★` : "☁️"}</span>
            </header>
            {open ? <Trail r={r} open st={st} ws={ws} rocket={at.region === ri ? at.node : null} /> : <p className="k-fog-note">{WORLD_COPY.fog}</p>}
          </section>
        );
      })}
    </div>
  );
}

/** The Captain's Quiz: five quick questions from the land's own lessons. Playing always earns one star. */
export function BossPage({ regionId }: { regionId: string }) {
  const st = useKids();
  const ws = worldStateOf(st);
  const rs = useMemo(() => regions(WORLD), []);
  const ri = rs.findIndex((r) => r.id === regionId);
  const r = rs[ri];
  const boss = r ? bossOf(r) : null;
  const checks = useMemo(() => (r ? reviewChecks(r, ws, WORLD) : []), [r]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState<{ stars: number; first: boolean } | null>(null);
  const back = <button className="k-btn" onClick={() => navigate("/kids/world")}>Back to the map</button>;
  if (!r || !boss || boss.kind !== "review" || !nodeOpen(boss, r, regionOpen(ri, rs, ws, WORLD), ws, WORLD)) {
    const line = boss && boss.kind !== "review" ? WORLD_COPY.games : r && !regionOpen(ri, rs, ws, WORLD) ? WORLD_COPY.fog : WORLD_COPY.lockedStop;
    return <div className="k-page k-world"><p className="k-world-intro">{line}</p>{back}</div>;
  }
  if (done) {
    return (
      <div className="k-page k-world">
        <article className="k-story k-boss-card k-boss-done">
          <span className="k-stop-big" aria-hidden>{done.first ? "🚩" : boss.art}</span>
          <h2>{boss.title}: {right} of {checks.length} right</h2>
          <Stars n={done.stars} />
          <p>{done.first ? WORLD_COPY.flag : done.stars < 3 ? WORLD_COPY.tryAgain : "Three stars! Great job."}</p>
          <div className="k-card-actions">{back}</div>
        </article>
      </div>
    );
  }
  const q = checks[i];
  const answered = picked != null;
  const order = optionOrder(q, i);
  const finish = () => {
    const n = starsFor(right, checks.length), first = !conquered(r, ws, WORLD);
    kids.earnStars(boss.id, n);
    setDone({ stars: n, first });
  };
  return (
    <div className="k-page k-world">
      <header className="k-hero">
        <span className="k-hero-emoji" aria-hidden>{boss.art}</span>
        <div><span className="k-eyebrow">{r.name}</span><h1>{boss.title}</h1></div>
      </header>
      {i === 0 && !answered && <p className="k-world-intro">{WORLD_COPY.boss}</p>}
      <article className="k-story k-boss-card">
        <span className="k-eyebrow">Question {i + 1} of {checks.length}</span>
        <h2 className="k-q">{q.q}</h2>
        <div className="k-answers">
          {order.map((k) => (
            <button key={k} disabled={answered} className={`k-answer${answered && k === q.answer ? " right" : answered && k === picked ? " wrong" : ""}`} aria-pressed={picked === k}
              onClick={() => { setPicked(k); if (k === q.answer) setRight((x) => x + 1); }}>{q.options[k]}</button>
          ))}
        </div>
        {answered && <p className="k-feedback" role="status">{picked === q.answer ? "🎉 Yes! " : "Good try! "}{q.why}</p>}
        {answered && (
          <div className="k-card-actions">
            {i < checks.length - 1
              ? <button className="k-btn k-btn-primary" onClick={() => { setI(i + 1); setPicked(null); }}>Next question →</button>
              : <button className="k-btn k-btn-primary" onClick={finish}>See my stars ⭐</button>}
          </div>
        )}
      </article>
    </div>
  );
}
