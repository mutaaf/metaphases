import { describe, expect, it } from "vitest";
import universeRaw from "../../data/universe.json" with { type: "json" };
import { SECTORS, UNIVERSE, sectorLabel } from "../../src/lib/data";

// 0178: the calendar's sector chip used `sec.split(" ")[0]`, so rows read "REAL", "HEALTH", "INFORMATION",
// "CONSUMER" (for two sectors) and "HOTELS,".
const lone = new Set(["real", "health", "information", "consumer", "communication", "hotels", "textiles"]);
const raw = Array.from(new Set(Object.values(universeRaw as unknown as Record<string, { sec: string }>).map((c) => c.sec)));

describe("sectorLabel (0178)", () => {
  it("gives every sector a whole word or phrase, never a lone first word or a trailing comma", () => {
    for (const sec of [...SECTORS, ...raw]) {
      const l = sectorLabel(sec);
      expect(l.length, sec).toBeGreaterThan(0);
      expect(l, sec).not.toMatch(/[,&]$/);
      if (sec.includes(" ")) expect(lone.has(l.toLowerCase()), `${sec} → ${l}`).toBe(false);
    }
  });
  it("tells Consumer Staples from Consumer Discretionary", () => {
    expect(sectorLabel("Consumer Staples")).not.toBe(sectorLabel("Consumer Discretionary"));
  });
  it("labels the cases the critic saw", () => {
    expect(sectorLabel("Real Estate")).toBe("Real estate");
    expect(sectorLabel("Health Care")).toBe("Health care");
    expect(sectorLabel("Information Technology")).toBe("Tech");
  });
  it("shows an unmapped sector in full", () => {
    expect(sectorLabel("Hotels, Restaurants & Leisure")).toBe("Hotels, Restaurants & Leisure");
    expect(sectorLabel("Marine")).toBe("Marine");
  });
  it("covers every sector the calendar can show with a short label", () => {
    for (const sec of new Set(Object.values(UNIVERSE).map((c) => c.sec))) expect(sectorLabel(sec).length, sec).toBeLessThanOrEqual(13);
  });
});
