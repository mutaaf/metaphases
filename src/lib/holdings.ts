import type { Holding } from "./store";

/** Compass's paste box: one holding per line (or `;`), ticker then dollar value ("QQQ 12k", "AAPL 4,000"). */
export function parseHoldings(text: string): Holding[] {
  const out: Holding[] = [];
  for (const line of text.split(/\n|;/)) {
    const m = line.trim().toUpperCase().match(/^([A-Z.\-]{1,6})[\s,:=$]+\$?([\d,]+(?:\.\d+)?)\s*(K)?/);
    if (m) out.push({ s: m[1], v: parseFloat(m[2].replace(/,/g, "")) * (m[3] ? 1000 : 1) });
  }
  return out;
}
