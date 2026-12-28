// 0019: "Explain like I'm new" — the deterministic sentence behind each "?" in the Everyday lens.
import { describe, expect, it } from "vitest";
import { explainNumber, explainQuestion, swingOn, type ExplainField } from "../../shared/explain";

const ADVICE = /\b(buy|sell|hold)\b|\b(price target|confiden|guarantee|should (?:own|invest))/i;
const ALL: ExplainField[] = ["eps", "revenue", "move", "quality"];

describe("explainNumber (0019)", () => {
  it("explains the EPS estimate as the bar, with the company's own figure", () => {
    const e = explainNumber("eps", { name: "Apple", eps: "$2.53" });
    expect(e.title).toBe("$2.53 a share");
    expect(e.lines[0]).toBe("Wall Street analysts expect Apple to earn about $2.53 for each share this quarter. That's the bar.");
    expect(e.lines.join(" ")).toMatch(/beat.*miss/);
  });

  it("says when the estimate isn't on the headline basis, or isn't in dollars", () => {
    const e = explainNumber("eps", { name: "Toyota", eps: "¥64.50", epsBasis: "gaap", foreign: true });
    expect(e.lines.join(" ")).toContain("official (GAAP)");
    expect(e.lines.join(" ")).toContain("not US dollars");
  });

  it("puts a typical move in dollars on $1,000, and never gives a direction", () => {
    const e = explainNumber("move", { name: "Nvidia", move: 7.84 });
    expect(e.title).toBe("±7.8%");
    expect(e.lines[1]).toBe("On $1,000 of the stock, that's a swing of about $78 either way.");
    expect(e.lines.join(" ")).toMatch(/average.*says nothing about which way/);
    expect(swingOn(4.8)).toBe("$48");
    expect(swingOn(12.5, 10000)).toBe("$1,250");
  });

  it("names the quality grade's checks and says it isn't a recommendation", () => {
    const e = explainNumber("quality", { name: "Apple", grade: "A-", factors: ["Valuation", "Profitability", "Growth", "Financial health"], factorsBelow: true });
    expect(e.lines[0]).toBe("Apple scores an A- on our long-term quality rules, where A is strongest and F is weakest.");
    expect(e.lines[1]).toBe("It's built from four checks: valuation, profitability, growth and financial health. Each check is listed below with its numbers.");
    // Hype Check doesn't list the checks: it points to the full read instead.
    expect(explainNumber("quality", { name: "Apple", grade: "C", factors: ["Growth"] }).lines[1]).toBe("It's built from one check: growth. The full read shows each check with its numbers.");
    expect(e.lines[2]).toMatch(/isn't a recommendation/);
    expect(explainNumber("quality", { name: "Ford", grade: "B" }).lines[0]).toContain("a B on");
  });

  it("a REIT's hidden estimate is explained as another measure, never as missing", () => {
    const e = explainNumber("eps", { name: "UDR", eps: null, reit: true });
    expect(e.title).toBe("Judged on FFO");
    expect(e.lines.join(" ")).not.toMatch(/don't have/);
    expect(explainQuestion("eps", { name: "UDR", reit: true }, "UDR")).toContain("(Judged on FFO)");
  });

  it("names Nasdaq when the estimate is Nasdaq's", () => {
    expect(explainNumber("eps", { name: "KB Home", eps: "$0.52", fromNasdaq: true }).lines[0]).toBe("Analysts' average estimate, from Nasdaq's calendar, is that KB Home earns about $0.52 for each share this quarter. That's the bar.");
  });

  it("never invents a number when the source has none", () => {
    expect(explainNumber("eps", { name: "Acme", eps: "—" }).title).toBe("No EPS estimate");
    expect(explainNumber("eps", { name: "Acme", eps: null }).lines[0]).toMatch(/don't have/);
    expect(explainNumber("revenue", { name: "Acme", revenue: null }).title).toBe("No revenue estimate");
    expect(explainNumber("move", { name: "Acme", move: null }).lines[0]).toMatch(/don't have enough past reports/);
    expect(explainNumber("quality", { name: "Acme", grade: null }).title).toBe("No quality grade");
    for (const f of ALL) expect(explainNumber(f, { name: "Acme" }).lines.join(" ")).not.toMatch(/\d/);
  });

  it("is never advice, in any state", () => {
    const full = { name: "Apple", reit: false, fromNasdaq: true, eps: "$2.53", revenue: "$124B", move: 4.2, grade: "B+" as const, factors: ["Valuation", "Growth"], epsBasis: "adjusted" as const, foreign: true };
    for (const f of ALL) {
      for (const c of [full, { name: "Apple" }]) {
        const e = explainNumber(f, c);
        expect(`${e.title} ${e.lines.join(" ")}`).not.toMatch(ADVICE);
        expect(e.lines.length).toBeGreaterThan(0);
        expect(e.lines.length).toBeLessThanOrEqual(4);
      }
    }
  });

  it("asks the AI about one number, under the no-advice rule", () => {
    const q = explainQuestion("move", { name: "Apple", move: 4.2 }, "AAPL");
    expect(q).toContain("AAPL's typical move (±4.2%)");
    expect(q).toMatch(/No advice/);
  });
});
