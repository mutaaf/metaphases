// 0228: the weekly refresh drops companies that stopped trading from data/universe.json (AES, TECH on Dec 20), so the
// gone-company lines (Compass, the sheet, the unfurl) can't take their name from the universe. data/delisted.json
// carries each entry's name, and a full `settle:delisted` run keeps entries whose symbol left the universe.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import universe from "../../data/universe.json" with { type: "json" };
import { delistedName, goneHoldings, keepDropped, type DelistedFile } from "../../shared/delisted";

const FILE: DelistedFile = JSON.parse(readFileSync(new URL("../../data/delisted.json", import.meta.url), "utf8"));
const U = universe as Record<string, { n: string }>;

describe("0228 delisted names", () => {
  it("every entry in data/delisted.json carries its company name", () => {
    for (const [s, e] of Object.entries(FILE.symbols)) expect(e.name, s).toMatch(/\S/);
  });

  it("names a gone holding that's no longer in the universe", () => {
    expect(U.TECH).toBeUndefined();
    expect(delistedName(FILE, "TECH")).toBe("Bio-Techne Corporation");
    const name = (s: string) => U[s]?.n ?? delistedName(FILE, s) ?? s;
    expect(goneHoldings([{ s: "TECH" }], FILE, name)[0].line).toMatch(/^Bio-Techne Corporation stopped trading on Dec 2, 2026/);
  });

  it("a full run keeps entries whose symbol left the universe, and drops none still in it", () => {
    const old: DelistedFile["symbols"] = { TECH: { day: "2026-12-02", form: "15-12G", reason: "acquired", name: "Bio-Techne Corporation" }, AAPL: { renamed: "X", name: "Apple" } };
    expect(keepDropped(old, new Set(["AAPL"]))).toEqual({ TECH: old.TECH });
  });
});
