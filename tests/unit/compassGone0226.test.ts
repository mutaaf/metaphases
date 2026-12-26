import { describe, expect, it } from "vitest";
import delistedFile from "../../data/delisted.json" with { type: "json" };
import { goneHoldings, renameHolding, type DelistedFile } from "../../shared/delisted";
import { parseHoldings } from "../../src/lib/holdings";

// 0226: Compass counted TECH's and ZI's dollars but never named either: no row, no note.
const FILE = delistedFile as unknown as DelistedFile;
const NAMES: Record<string, string> = { TECH: "Bio-Techne", ZI: "ZoomInfo Intermediate", AAPL: "Apple" };
const name = (s: string) => NAMES[s] ?? s;

describe("0226: Compass names holdings that stopped trading or were renamed", () => {
  const h = parseHoldings("VOO 20000\nQQQ 8000\nAAPL 5000\nTECH 2000\nZI 1000");

  it("gives one line each for TECH (acquired) and ZI (now GTM), in paste order, and none for live tickers", () => {
    const g = goneHoldings(h, FILE, name);
    expect(g.map((x) => x.s)).toEqual(["TECH", "ZI"]);
    expect(g[0].line).toBe("Bio-Techne stopped trading on Dec 2, 2026 (acquired). It has no reports to come.");
    expect(g[0].gone?.day).toBe("2026-12-02");
    expect(g[1].line).toBe("ZoomInfo Intermediate now trades as GTM.");
    expect(g[1].to).toBe("GTM");
  });

  it("says 'This company' when it has no name, and lists a symbol pasted twice once", () => {
    const g = goneHoldings([{ s: "LAZR" }, { s: "LAZR" }], FILE, (s) => s);
    expect(g).toHaveLength(1);
    expect(g[0].line).toBe("This company was delisted (its shares were removed from the exchange on Jan 23, 2026). It has no reports to come.");
  });

  it("maps a renamed ticker in the holdings, keeping order and value, and merges into a held new ticker", () => {
    expect(renameHolding(h, "ZI", "GTM").map((x) => `${x.s} ${x.v}`)).toEqual(["VOO 20000", "QQQ 8000", "AAPL 5000", "TECH 2000", "GTM 1000"]);
    expect(renameHolding([{ s: "ZI", v: 1000 }, { s: "GTM", v: 500 }], "ZI", "GTM")).toEqual([{ s: "GTM", v: 1500 }]);
  });
});
