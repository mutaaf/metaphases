// 0208 (and 0192): the plain-English "what it does" line said Apple "sells software and tech services", Cisco and
// Arista "run phone, internet or TV networks", KB Home "makes everyday things people buy every week", AMC "runs
// websites, apps or media", Airbnb "runs hotels", Uber "builds or moves the physical stuff", and kept "Incorporated".
import { describe, expect, it } from "vitest";
import universe from "../../data/universe.json" with { type: "json" };
import { whatTheyDo } from "../../shared/plain";

const U = universe as unknown as Record<string, { n: string; ind?: string | null }>;
// KBH and TOL sit outside the universe; Finnhub's profile industry for both is "Consumer products".
const EXTRA: Record<string, { n: string; ind: string }> = {
  KBH: { n: "KB Home", ind: "Consumer products" },
  TOL: { n: "Toll Brothers Inc", ind: "Consumer products" },
  MTH: { n: "Meritage Homes Corp", ind: "Consumer products" },
  TMHC: { n: "Taylor Morrison Home Corp", ind: "Consumer products" },
};
const all = { ...U, ...EXTRA };
const line = (s: string) => whatTheyDo(all[s].n, all[s].ind, s);

const WRONG: Record<string, string> = {
  AAPL: "sells software and tech services", DELL: "sells software and tech services", HPQ: "sells software and tech services",
  CSCO: "runs phone, internet or TV networks", ANET: "runs phone, internet or TV networks",
  AMC: "runs websites, apps or media people use every day",
  ABNB: "runs hotels, restaurants or entertainment", DASH: "runs hotels, restaurants or entertainment",
  UBER: "builds or moves the physical stuff the economy runs on",
  KBH: "makes everyday things people buy every week",
};

describe("whatTheyDo over the universe plus KBH and TOL (0208)", () => {
  it("no longer gives the listed names their wrong bucket sentence", () => {
    for (const [s, wrong] of Object.entries(WRONG)) expect(line(s), s).not.toContain(wrong);
  });

  it("says what they actually do", () => {
    expect(line("AAPL")).toBe("Apple makes iPhones, Macs and other devices, plus the services on them.");
    expect(line("DELL")).toBe("Dell Technologies makes computers, servers and data storage.");
    expect(line("HPQ")).toBe("HP makes computers and printers.");
    expect(line("ANET")).toBe("Arista Networks makes networking equipment for data centers.");
    expect(line("DASH")).toBe("Doordash runs an app that delivers food and groceries.");
    expect(line("CSCO")).toMatch(/networking equipment/);
    expect(line("AMC")).toMatch(/movie theaters/);
    expect(line("ABNB")).toMatch(/app/);
    expect(line("UBER")).toMatch(/ride/);
    for (const s of ["KBH", "TOL", "MTH", "TMHC"]) expect(line(s), s).toMatch(/ builds and sells new homes\.$/);
  });

  it("household-products makers keep the everyday line", () => {
    expect(line("CL")).toBe("Colgate-Palmolive makes everyday things people buy every week.");
    expect(line("PG")).toBe("Procter & Gamble makes everyday things people buy every week.");
  });

  it("bitcoin miners in the Technology bucket don't sell software", () => {
    for (const s of ["CLSK", "CORZ", "HUT", "BTDR", "MARA", "RIOT"]) expect(line(s), s).toMatch(/bitcoin/);
  });

  it("every line still fits the share card (three 34-character lines)", () => {
    const lines = (t: string) => t.split(" ").reduce((acc, w) => { const last = acc[acc.length - 1]; if (last && (last + " " + w).length <= 34) acc[acc.length - 1] = last + " " + w; else acc.push(w); return acc; }, [] as string[]).length;
    const before = new Set(["EXPD", "WAB"]);
    const long = Object.keys(all).filter((s) => !before.has(s) && lines(line(s)) > 3).map((s) => `${s}: ${line(s)}`);
    expect(long).toEqual([]);
  });
});

describe("legal suffixes (0208)", () => {
  it("strips Incorporated", () => {
    expect(whatTheyDo("UnitedHealth Group Incorporated", "Health Care", "UNH")).toMatch(/^UnitedHealth Group sells /);
    expect(whatTheyDo("Mastercard Incorporated", "Financial Services", "MA")).toMatch(/^Mastercard handles/);
  });
  it("strips Company, '& Company', 'and Company' and a leading 'The' that came with it", () => {
    expect(whatTheyDo("The Clorox Company", "Consumer products", "CLX")).toMatch(/^Clorox makes/);
    expect(whatTheyDo("Eli Lilly and Company", "Pharmaceuticals", "LLY")).toMatch(/^Eli Lilly works/);
    expect(whatTheyDo("Wells Fargo & Company", "Banking", "WFC")).toMatch(/^Wells Fargo handles/);
    expect(whatTheyDo("McCormick & Company, Incorporated", "Food Products", "MKC")).toMatch(/^McCormick makes/);
    expect(whatTheyDo("Willis Towers Watson Public Limited Company", "Insurance", "WTW")).toMatch(/^Willis Towers Watson handles/);
    expect(whatTheyDo("JPMorgan Chase & Co.", "Banking", "JPM")).toMatch(/^JPMorgan Chase handles/);
    expect(whatTheyDo("Deere & Co", "Machinery", "DE")).toMatch(/^Deere builds/);
    expect(whatTheyDo("Becton Dickinson and Co", "Health Care", "BDX")).toMatch(/^Becton Dickinson works/);
    expect(whatTheyDo("Merck & Co Inc", "Pharmaceuticals", "MRK")).toMatch(/^Merck & Co works/);
    expect(whatTheyDo("Chubb Limited", "Insurance", "CB")).toMatch(/^Chubb handles/);
    expect(whatTheyDo("3M Company", "Industrial Conglomerates", "MMM")).toMatch(/^3M /);
  });
  it("no universe name ends in a dangling '&' or 'and'", () => {
    // An unknown industry and no symbol leave just the short name: "X is a widgets company."
    const bad = Object.values(U).map((v) => whatTheyDo(v.n, "Widgets")).filter((l) => /(&|\band),? is a widgets company\.$/.test(l));
    expect(bad).toEqual([]);
  });
  it("leaves names without a legal suffix alone", () => {
    expect(whatTheyDo("The Trade Desk", "Media", "TTD")).toMatch(/^The Trade Desk /);
    expect(whatTheyDo("Ford Motor Co", "Automobiles", "F")).toBe("Ford Motor makes cars or car parts.");
  });
});
