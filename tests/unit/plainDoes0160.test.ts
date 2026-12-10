// 0160: the plain-English "what they do" line said Amgen, AbbVie, Gilead and Moderna "sell software and tech services"
// ("Biotechnology" contains "technology"), THOR "makes cars", and ~50 names read as filler ("is a building company").
import { describe, expect, it } from "vitest";
import universe from "../../data/universe.json" with { type: "json" };
import { whatTheyDo } from "../../shared/plain";

const U = universe as unknown as Record<string, { n: string; ind?: string | null }>;
const rows = Object.entries(U).map(([s, v]) => ({ s, n: v.n, ind: v.ind ?? null, line: whatTheyDo(v.n, v.ind, s) }));

describe("whatTheyDo over the whole universe (0160)", () => {
  it("never tells a health, biotech or pharma company it sells software", () => {
    const bad = rows.filter((r) => r.ind && /bio|pharma|health/i.test(r.ind) && /software/i.test(r.line));
    expect(bad.map((r) => `${r.s}: ${r.line}`)).toEqual([]);
  });

  it("gives every universe industry a real sentence, never 'is a … company.'", () => {
    const filler = rows.filter((r) => /is an? .* company\.$/.test(r.line));
    expect(filler.map((r) => `${r.s} (${r.ind}): ${r.line}`)).toEqual([]);
  });

  it("biotechs work on medicines", () => {
    for (const s of ["AMGN", "MRNA", "ABBV", "GILD"]) expect(rows.find((r) => r.s === s)!.line).toMatch(/medicines/);
  });

  it("homebuilders build homes, not household products", () => {
    for (const s of ["DHI", "LEN", "NVR", "PHM"]) expect(rows.find((r) => r.s === s)!.line).toMatch(/homes/);
  });
});

describe("whatTheyDo cases (0160)", () => {
  it("matches health before the generic technology pattern", () => {
    expect(whatTheyDo("Amgen Inc", "Biotechnology")).toBe("Amgen works on medicines, healthcare or medical devices.");
    expect(whatTheyDo("Veeva", "Health Care Technology")).toBe("Veeva works on medicines, healthcare or medical devices.");
    expect(whatTheyDo("Microsoft Corp", "Technology")).toBe("Microsoft sells software and tech services.");
  });
  it("THOR makes RVs, not cars; other automakers still make cars", () => {
    expect(whatTheyDo("Thor Industries Inc", "Automobiles", "THO")).toBe("Thor Industries makes RVs and camper trailers.");
    expect(whatTheyDo("Thor Industries Inc", "Automobiles", "THO")).not.toMatch(/cars/);
    expect(whatTheyDo("Ford Motor Co", "Automobiles", "F")).toBe("Ford Motor makes cars or car parts.");
  });
  it("a symbol override wins over the industry, an unknown symbol falls back to it", () => {
    expect(whatTheyDo("Sony Group Corp", "Consumer products", "SONY")).toMatch(/electronics/);
    expect(whatTheyDo("Colgate-Palmolive Company", "Consumer products", "CL")).toMatch(/everyday/);
  });
  it("an industry outside the list still reads as a sentence", () => {
    expect(whatTheyDo("Acme Inc.", "Widgets")).toBe("Acme is a widgets company.");
  });
});
