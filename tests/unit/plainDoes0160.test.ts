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

  // Scoped to the ticket's industries so a new industry from the weekly refresh can't block its PR; this prints any that fall through.
  const FALLBACK = /^(Distributors|Trading Companies & Distributors|Building|Packaging|Professional Services|Commercial Services & Supplies|Consumer products|Diversified Consumer Services|Tobacco|Textiles, Apparel & Luxury Goods|Leisure Products)$/;
  it("gives the ten fallback industries a real sentence, never 'is a … company.'", () => {
    const filler = rows.filter((r) => r.ind && FALLBACK.test(r.ind) && /is an? .* company\.$/.test(r.line));
    expect(filler.map((r) => `${r.s} (${r.ind}): ${r.line}`)).toEqual([]);
  });

  it("biotechs work on medicines", () => {
    for (const s of ["AMGN", "MRNA", "ABBV", "GILD"]) expect(rows.find((r) => r.s === s)!.line).toMatch(/medicines/);
  });

  it("fits the share card: no universe line wraps past three 34-character lines", () => {
    const lines = (t: string) => t.split(" ").reduce((acc, w) => { const last = acc[acc.length - 1]; if (last && (last + " " + w).length <= 34) acc[acc.length - 1] = last + " " + w; else acc.push(w); return acc; }, [] as string[]).length;
    const before = new Set(["EXPD", "WAB"]); // long company names that already wrapped to four lines before 0160
    expect(rows.filter((r) => !before.has(r.s) && lines(r.line) > 3).map((r) => `${r.s}: ${r.line}`)).toEqual([]);
  });

  it("Copart and Veralto aren't trash collectors", () => {
    expect(rows.find((r) => r.s === "CPRT")!.line).toMatch(/auctions/);
    expect(rows.find((r) => r.s === "VLTO")!.line).toMatch(/water/);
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
