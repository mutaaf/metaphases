// Market World (0037): the conquer-the-map journey from the Moon Club app, on the web at /kids/world.
// A port of moon-club MoonClubCore `World.swift`: regions hold nodes (a unit trail, one lesson, a quest,
// a game, Guess the Report Card, a boss or an optional Review stop); each node earns 0–3 stars. Pure rules,
// so unlocking, stars and points are tested here and exported as `world` vectors (npm run export:kids), so
// the app and the web can't drift apart. Keep the two in step.
import { GAME_IDS, type LessonPack, type PackNode, type PackRegion } from "./kidsPacks";

export interface WorldLesson { id: string; unit: string; track?: string; since?: string; steps: { t: string }[] }
/** What the rules read from the content: the map, lessons and which tracks are optional (challenge). */
export interface WorldContent { regions: PackRegion[]; lessons: WorldLesson[]; units: { id: string }[]; optionalTracks: string[]; chapters: string[] }
/** What the rules read from a child's progress. `stars` holds what games and bosses earned, by node id. */
export interface WorldState { lessons: string[]; questDone: boolean; chapters: string[]; guesses: { result?: "right" | "wrong" }[]; stars?: Record<string, number> }

/** The rules' view of a lesson pack (Core on the web). `chapters`: the quest chapters this build has. */
export function worldContent(p: Pick<LessonPack, "regions" | "units" | "tracks">, chapters: string[]): WorldContent {
  return {
    regions: p.regions ?? [],
    units: p.units.map((u) => ({ id: u.id })),
    lessons: p.units.flatMap((u) => u.lessons.map((l) => ({ id: l.id, unit: u.id, track: l.track, since: l.since, steps: l.steps }))),
    optionalTracks: (p.tracks ?? []).filter((t) => t.optional).map((t) => t.id),
    chapters,
  };
}

export const isBoss = (n: PackNode) => n.kind === "review" || n.kind === "timeMachine";
/** Optional stops (Review stops) never block the trail or the boss, and don't count toward map stars. */
export const isOptional = (n: PackNode) => n.kind === "practice";
export const bossOf = (r: PackRegion) => r.nodes[r.nodes.length - 1];

const chapterSet = (c: WorldContent) => new Set([...c.chapters, "lemonade"]);

/** The map: nodes that point at content this build doesn't have are dropped, never shown broken, and a
 *  region left with fewer than two required stops is dropped too. */
export function regions(c: WorldContent): PackRegion[] {
  const lessonIds = new Set(c.lessons.map((l) => l.id)), unitIds = new Set(c.units.map((u) => u.id)), chapters = chapterSet(c);
  const known = (n: PackNode) =>
    n.kind === "unit" ? unitIds.has(n.ref ?? "") :
    n.kind === "lesson" ? lessonIds.has(n.ref ?? "") :
    n.kind === "quest" ? chapters.has(n.ref ?? "") :
    n.kind === "game" ? GAME_IDS.includes(n.ref ?? "") :
    n.kind === "review" || n.kind === "timeMachine" ? !!n.ref :
    n.kind === "guess" || n.kind === "practice";
  return c.regions.map((r) => ({ ...r, nodes: r.nodes.filter(known) })).filter((r) => r.nodes.filter((n) => !isOptional(n)).length >= 2);
}

const requiredLessons = (c: WorldContent, unit: string) => c.lessons.filter((l) => l.unit === unit && !(l.track && c.optionalTracks.includes(l.track)));

/** The lessons a region covers (the Captain's Quiz draws from them). */
export function lessonsOf(r: PackRegion, c: WorldContent): WorldLesson[] {
  return r.nodes.flatMap((n) => (n.kind === "unit" ? c.lessons.filter((l) => l.unit === n.ref) : n.kind === "lesson" ? c.lessons.filter((l) => l.id === n.ref) : []));
}

/** 0–3 stars for a node. Lesson-based nodes earn stars from finished lessons; games and bosses store theirs. */
export function stars(n: PackNode, s: WorldState, c: WorldContent): number {
  const stored = Math.min(3, s.stars?.[n.id] ?? 0);
  switch (n.kind) {
    case "unit": {
      // Optional (challenge) lessons never count. Lessons added to a unit later (`since`) are a bonus: a child who
      // finished the unit as it was keeps their stars when it grows.
      const ls = requiredLessons(c, n.ref ?? "");
      const score = (xs: WorldLesson[]) => {
        const done = xs.filter((l) => s.lessons.includes(l.id)).length;
        if (!xs.length || done === 0) return 0;
        return done === xs.length ? 3 : done * 2 >= xs.length ? 2 : 1;
      };
      return Math.max(stored, score(ls), score(ls.filter((l) => l.since == null)));
    }
    case "lesson": return Math.max(stored, s.lessons.includes(n.ref ?? "") ? 3 : 0);
    case "quest": return Math.max(stored, (n.ref === "lemonade" ? s.questDone : s.chapters.includes(n.ref ?? "")) ? 3 : 0);
    case "guess": {
      const right = s.guesses.filter((g) => g.result === "right").length;
      return Math.max(stored, !s.guesses.length ? 0 : right >= 3 ? 3 : right >= 1 ? 2 : 1);
    }
    default: return stored;
  }
}

export const conquered = (r: PackRegion, s: WorldState, c: WorldContent) => stars(bossOf(r), s, c) > 0;

/** Region 0 is always open; the next opens once the one before is conquered (its boss has a star). */
export function regionOpen(i: number, rs: PackRegion[], s: WorldState, c: WorldContent): boolean {
  return i <= 0 || (i < rs.length && conquered(rs[i - 1], s, c));
}

/** A node opens once the node before it has a star; the boss opens once every other node has one. */
export function nodeOpen(n: PackNode, r: PackRegion, open: boolean, s: WorldState, c: WorldContent): boolean {
  const i = r.nodes.findIndex((x) => x.id === n.id);
  if (!open || i < 0) return false;
  if (isOptional(n)) return true;
  // A stop you already have stars on never locks again (new stops can appear before it when the map grows).
  if (stars(n, s, c) > 0) return true;
  if (isBoss(n)) return r.nodes.slice(0, -1).filter((x) => !isOptional(x)).every((x) => stars(x, s, c) > 0);
  const prev = r.nodes.slice(0, i).filter((x) => !isOptional(x)).at(-1);
  return !prev || stars(prev, s, c) > 0;
}

/** Where Luna's rocket waits: the first open node without a star in the first land not yet conquered (new stops in
 *  a conquered land don't pull the rocket back); then any open node without a star; then the last open boss. */
export function current(rs: PackRegion[], s: WorldState, c: WorldContent): { region: number; node: number } {
  const scan = (skipConquered: boolean) => {
    for (let ri = 0; ri < rs.length; ri++) {
      const r = rs[ri];
      if (!regionOpen(ri, rs, s, c) || (skipConquered && conquered(r, s, c))) continue;
      for (let ni = 0; ni < r.nodes.length; ni++) {
        const n = r.nodes[ni];
        if (!isOptional(n) && nodeOpen(n, r, true, s, c) && stars(n, s, c) === 0) return { region: ri, node: ni };
      }
    }
    return null;
  };
  const at = scan(true) ?? scan(false);
  if (at) return at;
  if (!rs.length) return { region: 0, node: 0 };
  let last = 0;
  rs.forEach((_, i) => { if (regionOpen(i, rs, s, c)) last = i; });
  return { region: last, node: rs[last].nodes.length - 1 };
}

/** Points from the map: 5 per star on games and bosses (lessons and quests already score on their own). */
export function points(s: WorldState, c: WorldContent): number {
  if (!s.stars || !Object.keys(s.stars).length) return 0;
  return regions(c).flatMap((r) => r.nodes).reduce((acc, n) => (n.kind === "game" || isBoss(n) ? acc + 5 * stars(n, s, c) : acc), 0);
}

export function totalStars(s: WorldState, c: WorldContent): { have: number; of: number } {
  const ns = regions(c).flatMap((r) => r.nodes).filter((n) => !isOptional(n));
  return { have: ns.reduce((a, n) => a + stars(n, s, c), 0), of: ns.length * 3 };
}

/** Stars from a round score (right answers out of total). Playing always earns one star. */
export function starsFor(right: number, total: number): number {
  if (total <= 0) return 0;
  const r = right / total;
  return r >= 0.99 ? 3 : r >= 0.6 ? 2 : 1;
}

/** Stars only go up, and never past 3 (the app merges devices as the best of each, too). */
export function earn(stored: Record<string, number> | undefined, id: string, n: number): Record<string, number> {
  const was = stored?.[id] ?? 0;
  return { ...(stored ?? {}), [id]: Math.max(was, Math.min(3, Math.max(0, Math.round(n)))) };
}

// ── The Captain's Quiz (review boss): five quick questions from the land's own lessons ──────────────
export interface WorldCheck { q: string; options: string[]; answer: number; why: string }
/** A small seeded shuffle (mulberry32), so a land's quiz is the same every visit and testable. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Challenge (optional-track) lessons join the quiz only once the child has played them. */
export function reviewChecks(r: PackRegion, s: WorldState, c: WorldContent, per = 5): WorldCheck[] {
  const ls = lessonsOf(r, c).filter((l) => !(l.track && c.optionalTracks.includes(l.track)) || s.lessons.includes(l.id));
  const all = ls.flatMap((l) => l.steps.filter((x) => x.t === "check") as unknown as WorldCheck[]);
  const next = rng([...r.id].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5));
  const pool = [...all];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = pool.slice(0, per).map(({ q, options, answer, why }) => ({ q, options, answer, why }));
  // Like the app: a land with no questions still has a boss to beat, never a stop that can't be won.
  return out.length ? out : [{ q: "Ready to plant your flag?", options: ["Yes!"], answer: 0, why: "Onward!" }];
}

/** The order a question's options are shown in: a seeded shuffle per question, so the right answer moves around
 *  (every Core check lists it first) but stays put when the card redraws. */
export function optionOrder(q: WorldCheck, round: number): number[] {
  const next = rng(Math.imul(round + 1, 0x9e3779b1) ^ [...q.q].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5));
  const o = q.options.map((_, i) => i);
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}

/** The map's own words (region and stop names come from the pack). Held to FK ≤ 5 by a unit test. */
export const WORLD_COPY = {
  intro: "Cross the map one stop at a time. Each stop can give you up to three stars.",
  fog: "Fog hides this land. Win the boss of the land before it to clear the fog.",
  lockedStop: "Get a star on the stop before this one first.",
  boss: "Five quick questions from this land. Win them to plant your flag!",
  games: "The chart games and the Chart Time Machine are in the Moon Club app for now. Charts give clues, not promises.",
  practice: "A Review stop is extra practice. You can skip it.",
  flag: "You planted your flag! The next land is open.",
  tryAgain: "Good try! You still get a star. Play again for more.",
} as const;
