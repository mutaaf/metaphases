import { describe, expect, it } from "vitest";
import { notLikeForLike, readEstimate } from "../../shared/currency";

// 0136: Critic 2026-12-02. Salesforce's Read said "versus $5.90 last quarter" (Finnhub, the company's non-GAAP,
// including a $2.53 one-off gain) while its history row for the same quarter said $4.95 (Nasdaq).
describe("readEstimate: one quarter, one explained actual (0136)", () => {
  it("CRM: a split names both sources and doesn't set the drop out as like for like", () => {
    const s = readEstimate("Salesforce", 3.47, "USD", 5.9, 4.95)!;
    expect(s).toContain("Wall Street expects $3.47 a share, versus $5.90 last quarter on the same basis as that estimate.");
    expect(s).toContain("Nasdaq's figure for that quarter, in the report history, is $4.95");
    expect(s).toMatch(/aren't like for like/);
    expect(s).not.toMatch(/\b(buy|sell)\b/i);
  });

  it("ADBE control: the same actual on both is one plain comparison", () => {
    expect(readEstimate("Adobe", 5.87, "USD", 6.13, 6.13)).toBe("Wall Street expects $5.87 a share, versus $6.13 last quarter.");
  });

  it("a cent apart is the same actual (rounding between the feeds)", () => {
    expect(readEstimate("X", 1.0, "USD", 1.02, 1.01)).toBe("Wall Street expects $1.00 a share, versus $1.02 last quarter.");
  });

  it("CHWY: the history row's miss can't sit unexplained beside a higher 'last quarter'", () => {
    const s = readEstimate("Chewy", 0.24, "USD", 0.2, 0.16)!;
    expect(s).toContain("versus $0.20 last quarter on the same basis as that estimate");
    expect(s).toContain("$0.16");
    expect(s).not.toMatch(/like for like/);
  });

  it("no history actual keeps the plain line", () => {
    expect(readEstimate("NVIDIA", 2.53, "USD", 2.1, null)).toBe("Wall Street expects $2.53 a share, versus $2.10 last quarter.");
  });

  it("a wide gap with agreeing sources still says the quarters aren't like for like", () => {
    expect(readEstimate("Retailer", 1.0, "USD", 2.6, 2.6)).toMatch(/^Wall Street expects \$1\.00 a share, versus \$2\.60 last quarter\. The two quarters aren't like for like/);
  });

  it("notLikeForLike: 1.5× either way, same sign, off zero", () => {
    expect(notLikeForLike(3.47, 5.9)).toBe(true);
    expect(notLikeForLike(1, 0.6)).toBe(true);
    expect(notLikeForLike(1, 1.4)).toBe(false);
    expect(notLikeForLike(1, 0.7)).toBe(false);
    expect(notLikeForLike(-0.1, 0.2)).toBe(false); // a turnaround isn't a one-off
    expect(notLikeForLike(0.001, 0.5)).toBe(false); // near-zero estimates have no ratio
  });

  it("a foreign-currency estimate is never compared, whatever the history says", () => {
    const s = readEstimate("Toyota", 64.4986, "JPY", 7.57, 2.1)!;
    expect(s).not.toContain("last quarter");
    expect(s).not.toContain("Nasdaq");
  });
});
