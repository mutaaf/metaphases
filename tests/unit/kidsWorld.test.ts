// 0037: Market World rules on the web, ported from moon-club MoonClubCore WorldTests.swift.
import { describe, expect, it } from "vitest";
import { CORE_PACK, KID_TERMS, LESSONS } from "../../shared/kidsContent";
import { CHAPTERS } from "../../shared/kidsQuestContent";
import { fkGrade } from "../../shared/kids";
import {
  bossOf, conquered, current, earn, isBoss, lessonsOf, nodeOpen, optionOrder, points, regionOpen, regions, reviewChecks, stars, starsFor, totalStars,
  worldContent, type WorldState,
} from "../../shared/kidsWorld";
import { WORLD_COPY } from "../../shared/kidsWorld";

const c = worldContent(CORE_PACK, CHAPTERS.map((x) => x.id));
const blank = (): WorldState => ({ lessons: [], questDone: false, chapters: [], guesses: [], stars: {} });
const finish = (s: WorldState, ids: string[]) => ({ ...s, lessons: [...new Set([...s.lessons, ...ids])] });
const unitLessons = (...units: string[]) => LESSONS.filter((l) => units.includes(l.unit)).map((l) => l.id);

describe("Market World map (0037)", () => {
  it("has the seven regions, each ending with one boss, and no broken or repeated nodes", () => {
    const rs = regions(c);
    expect(rs.map((r) => r.id)).toEqual(["coast", "isle", "canyon", "trails", "peaks", "sea", "castle"]);
    for (const r of rs) {
      expect(isBoss(bossOf(r)), r.id).toBe(true);
      expect(r.nodes.filter(isBoss).length, r.id).toBe(1);
      expect(r.nodes.length, r.id).toBeGreaterThanOrEqual(3);
      expect(r.nodes.length, r.id).toBeLessThanOrEqual(12);
    }
    const ids = rs.flatMap((r) => r.nodes.map((n) => n.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of ["candle", "wicks", "tug-of-war", "trend", "sideways", "zoom-out", "floor-ceiling", "breakout", "clues", "volume", "moving-average", "report-jump"]) {
      expect(rs.flatMap((r) => r.nodes).some((n) => n.kind === "lesson" && n.ref === l), l).toBe(true);
    }
  });

  it("drops nodes that point at missing content, and regions left with one stop", () => {
    const thin = { ...c, regions: [{ id: "x", name: "X", blurb: "", art: "", hue: "sky", nodes: [{ id: "x1", title: "", art: "", kind: "lesson" as const, ref: "nope" }, { id: "x2", title: "", art: "", kind: "review" as const, ref: "x" }] }, ...c.regions] };
    expect(regions(thin).map((r) => r.id)).not.toContain("x");
    const odd = { ...c, regions: [{ ...c.regions[0], nodes: [...c.regions[0].nodes.slice(0, 2), { id: "g", title: "", art: "", kind: "game" as const, ref: "notAGame" }, bossOf(c.regions[0])] }] };
    expect(regions(odd)[0].nodes.map((n) => n.id)).not.toContain("g");
  });

  it("unlocks the map in order: the quest, then each stop, the boss last, then the next land", () => {
    const rs = regions(c);
    let s = blank();
    expect(regionOpen(0, rs, s, c)).toBe(true);
    expect(regionOpen(1, rs, s, c)).toBe(false);
    expect(current(rs, s, c)).toEqual({ region: 0, node: 0 });
    expect(nodeOpen(rs[0].nodes[0], rs[0], true, s, c)).toBe(true);
    expect(nodeOpen(rs[0].nodes[1], rs[0], true, s, c)).toBe(false);
    s = { ...s, questDone: true };
    expect(stars(rs[0].nodes[0], s, c)).toBe(3);
    expect(nodeOpen(rs[0].nodes[1], rs[0], true, s, c)).toBe(true);
    expect(current(rs, s, c)).toEqual({ region: 0, node: 1 });
    expect(nodeOpen(bossOf(rs[0]), rs[0], true, s, c)).toBe(false);
    // One lesson in a unit earns a star; the whole unit earns three.
    s = finish(s, ["money"]);
    expect(stars(rs[0].nodes[1], s, c)).toBe(1);
    s = finish(s, unitLessons("money"));
    expect(stars(rs[0].nodes[1], s, c)).toBe(3);
    s = finish(s, unitLessons("earning", "goals", "spending", "safety", "companies", "shares", "piggy"));
    expect(nodeOpen(bossOf(rs[0]), rs[0], true, s, c)).toBe(true);
    // The optional Review stop never blocks the boss and is always open.
    const practice = rs[0].nodes.find((n) => n.kind === "practice")!;
    expect(nodeOpen(practice, rs[0], true, blank(), c)).toBe(true);
    s = { ...s, stars: earn(s.stars, "coast-boss", 2) };
    expect(conquered(rs[0], s, c)).toBe(true);
    expect(regionOpen(1, rs, s, c)).toBe(true);
    expect(current(rs, s, c).region).toBe(1);
  });

  it("challenge lessons never count toward a unit's stars", () => {
    const growing = regions(c)[1].nodes.find((n) => n.ref === "growing")!;
    const req = LESSONS.filter((l) => l.unit === "growing" && l.track !== "challenge").map((l) => l.id);
    expect(req.length).toBeLessThan(unitLessons("growing").length);
    expect(stars(growing, finish(blank(), req), c)).toBe(3);
  });

  it("Guess the Report Card earns stars from right guesses", () => {
    const g = regions(c)[6].nodes.find((n) => n.kind === "guess")!;
    expect(stars(g, blank(), c)).toBe(0);
    expect(stars(g, { ...blank(), guesses: [{}] }, c)).toBe(1);
    expect(stars(g, { ...blank(), guesses: [{ result: "right" }] }, c)).toBe(2);
    expect(stars(g, { ...blank(), guesses: [{ result: "right" }, { result: "right" }, { result: "right" }] }, c)).toBe(3);
  });

  it("stars never go down, clamp at 3 and score 5 points each on games and bosses", () => {
    let st = earn(undefined, "canyon-build", 3);
    st = earn(st, "canyon-build", 1);
    st = earn(st, "canyon-read", 9);
    expect(st).toEqual({ "canyon-build": 3, "canyon-read": 3 });
    expect(points({ ...blank(), stars: st }, c)).toBe(30);
    expect(points(blank(), c)).toBe(0);
    expect(starsFor(3, 3)).toBe(3);
    expect(starsFor(2, 3)).toBe(2);
    expect(starsFor(0, 3)).toBe(1);
    expect(starsFor(0, 0)).toBe(0);
    const t = totalStars(blank(), c);
    expect(t.have).toBe(0);
    expect(t.of).toBe(regions(c).flatMap((r) => r.nodes).filter((n) => n.kind !== "practice").length * 3);
  });

  it("the rocket never goes back into a conquered land, and rests on the last boss when all is done", () => {
    const rs = regions(c);
    const all = finish({ ...blank(), questDone: true, chapters: ["save", "dividends"], guesses: [{ result: "right" }, { result: "right" }, { result: "right" }] }, LESSONS.map((l) => l.id));
    const everyStar = Object.fromEntries(rs.flatMap((r) => r.nodes.map((n) => [n.id, 3])));
    expect(current(rs, { ...all, stars: everyStar }, c)).toEqual({ region: rs.length - 1, node: rs.at(-1)!.nodes.length - 1 });
  });

  it("the Captain's Quiz asks five of the land's own questions, the same each visit", () => {
    const rs = regions(c);
    const q = reviewChecks(rs[0], blank(), c);
    expect(q).toHaveLength(5);
    expect(reviewChecks(rs[0], blank(), c)).toEqual(q);
    const own = lessonsOf(rs[0], c).flatMap((l) => l.steps).filter((x) => x.t === "check").map((x) => (x as unknown as { q: string }).q);
    for (const x of q) { expect(own).toContain(x.q); expect(x.answer).toBeLessThan(x.options.length); }
    // Challenge lessons only join once played.
    const challenge = lessonsOf(rs[1], c).filter((l) => l.track === "challenge").flatMap((l) => l.steps).filter((x) => x.t === "check").map((x) => (x as unknown as { q: string }).q);
    expect(challenge.length).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) for (const x of reviewChecks(rs[1], blank(), c, 50)) expect(challenge).not.toContain(x.q);
  });

  it("the right answer moves around between questions, and stays put on a redraw", () => {
    const rs = regions(c);
    const slots = rs.flatMap((r) => reviewChecks(r, blank(), c).map((q, i) => { const o = optionOrder(q, i); expect([...o].sort()).toEqual(q.options.map((_, k) => k)); expect(optionOrder(q, i)).toEqual(o); return o.indexOf(q.answer); }));
    expect(new Set(slots).size).toBeGreaterThan(1);
    expect(slots.filter((x) => x === 0).length).toBeLessThan(slots.length * 0.7);
  });

  it("a land with no questions still has a boss that can be won", () => {
    const bare = { ...c, lessons: c.lessons.map((l) => ({ ...l, steps: l.steps.filter((x) => x.t !== "check") })) };
    expect(reviewChecks(regions(bare)[0], blank(), bare)).toEqual([{ q: "Ready to plant your flag?", options: ["Yes!"], answer: 0, why: "Onward!" }]);
  });

  it("the map's own words are simple (FK ≤ 5) and teach patterns as clues, not promises", () => {
    for (const [k, t] of Object.entries(WORLD_COPY)) {
      expect(fkGrade(t), `${k}: ${t}`).toBeLessThanOrEqual(5);
      expect(t, k).not.toMatch(/\b(will go up|always goes up|guarantee|promise you|sure thing|buy|sell)\b/i);
    }
    expect(WORLD_COPY.games).toMatch(/clue/i);
    // Chart words the map shows have a tap-a-word card.
    for (const w of ["candle", "trend"]) expect(Object.keys(KID_TERMS)).toContain(w);
  });
});
