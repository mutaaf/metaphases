// 0213: the Health Care bucket said UnitedHealth, CVS, Cigna, Elevance, Humana and Centene "work on medicines,
// healthcare or medical devices" (they're health insurers), the cruise lines "run hotels", and Charter "runs websites,
// apps or media". "The Cigna Group" also lost its name to "The Cigna".
import { describe, expect, it } from "vitest";
import universe from "../../data/universe.json" with { type: "json" };
import { shortName, whatTheyDo } from "../../shared/plain";

const U = universe as unknown as Record<string, { n: string; ind?: string | null }>;
const line = (s: string) => whatTheyDo(U[s].n, U[s].ind, s);

const INSURERS = ["UNH", "ELV", "CNC", "HUM", "CI", "CVS"];
const CRUISES = ["CCL", "RCL", "NCLH"];

describe("whatTheyDo for insurers, cruise lines and Charter (0213)", () => {
  it("are all in the universe", () => {
    for (const s of [...INSURERS, ...CRUISES, "CHTR"]) expect(U[s], s).toBeTruthy();
  });

  it("no longer give the bucket sentence", () => {
    for (const s of INSURERS) expect(line(s), s).not.toContain("works on medicines, healthcare or medical devices");
    for (const s of CRUISES) expect(line(s), s).not.toContain("runs hotels, restaurants or entertainment");
    expect(line("CHTR")).not.toContain("runs websites, apps or media people use every day");
  });

  it("name health insurance, cruises or cable", () => {
    for (const s of INSURERS) expect(line(s), s).toMatch(/health (insurance|plans)/);
    for (const s of CRUISES) expect(line(s), s).toMatch(/cruise/);
    expect(line("CHTR")).toMatch(/cable/);
    expect(line("UNH")).toMatch(/^UnitedHealth Group /);
    expect(line("CI")).toMatch(/^Cigna /);
  });

  it("read exactly as written", () => {
    expect(line("UNH")).toBe("UnitedHealth Group sells health insurance and runs clinics and pharmacy services.");
    expect(line("HUM")).toBe("Humana sells health insurance, mostly Medicare plans.");
    expect(line("CVS")).toBe("CVS Health runs CVS drugstores, Aetna health insurance and Caremark drug benefits.");
    expect(line("RCL")).toBe("Royal Caribbean Cruises runs Royal Caribbean, Celebrity and Silversea cruises.");
    expect(line("CHTR")).toBe("Charter Communications runs the Spectrum cable TV, internet and phone network.");
  });

  it("drug makers keep the medicines line", () => {
    expect(line("LLY")).toMatch(/works on medicines/);
    expect(line("JNJ")).toMatch(/works on medicines/);
  });
});

describe("shortName (0213)", () => {
  it("drops the legal name for the What to watch card", () => {
    expect(shortName("Meta Platforms, Inc.")).toBe("Meta Platforms");
    expect(shortName("UnitedHealth Group Incorporated")).toBe("UnitedHealth Group");
  });
  it("drops the 'The' that came with 'Group'", () => {
    expect(shortName("The Cigna Group")).toBe("Cigna");
    expect(shortName("The Clorox Company")).toBe("Clorox");
    expect(shortName("The Goldman Sachs Group, Inc.")).toBe("The Goldman Sachs Group");
  });
});
