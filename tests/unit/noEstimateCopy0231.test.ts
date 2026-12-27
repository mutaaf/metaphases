import { describe, expect, it } from "vitest";
import { justResult } from "../../shared/reported";
import { NO_BAR_TITLE, noBarFootnote } from "../../shared/basisWords";
import { factsFor } from "../../worker/ai/prompts";

// 0231: KB Home's Dec 22 report missed a consensus Nasdaq listed, but none reached our sources (the feed skipped the
// quarter, Nasdaq has answered 520 since). A reported row with no estimate says our sources lacked one, never that
// "no estimate … is on record", which a new investor reads as "nobody expected anything".
const ON_RECORD = /no estimate[^.]*on record|is on record/i;

describe("0231: a reported row with no estimate blames our sources, not the market", () => {
  it("the sheet's Result cell and its note", () => {
    const r = justResult({ epsA: 1.07, epsE: null });
    expect(r.text).toBe("No estimate in our sources");
    expect(r.tone).toBe("");
    expect(r.why).toBe("Our sources didn't carry an estimate for this report on the same basis as the company's figure, so we don't call it a beat or a miss.");
  });

  it("the history footnote and the calendar row's title", () => {
    const f = noBarFootnote([{ epsA: 1.07, epsE: null }]);
    expect(f).toBe("\"—\" before an actual: our sources didn't carry an estimate on the same basis as the company's figure for that report, so it isn't a beat or a miss and isn't in the beat record.");
    expect(NO_BAR_TITLE).toBe("Our sources didn't carry an estimate on the same basis as the company's figure for this report, so it isn't a beat or a miss.");
    expect(f).not.toMatch(ON_RECORD);
    expect(NO_BAR_TITLE).not.toMatch(ON_RECORD);
  });

  it("the AI facts say the same and never compute a surprise", () => {
    const f = factsFor("ticker", { symbol: "KBH", justReported: { date: "2026-12-22", quarter: 4, year: 2026, epsA: 1.07, epsE: null, currency: "USD" } }).join("\n");
    expect(f).toMatch(/Our sources didn't carry an estimate on that figure's basis/);
    expect(f).not.toMatch(ON_RECORD);
    expect(f).not.toMatch(/estimate of —/);
  });
});
