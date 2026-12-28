/** 0238: Street View's bar labels every segment in one unit, a count of analysts with its rating ("13 hold"),
 *  never a percent beside bare counts. The UI hides a label that doesn't fit its segment; the title keeps it. */
export type StreetSplit = { buy: number; hold: number; sell: number };
export type StreetSegment = { key: "buy" | "hold" | "sell"; n: number; label: string; title: string };

export function streetSegments(s: StreetSplit): StreetSegment[] {
  return (["buy", "hold", "sell"] as const).map((key) => {
    const n = Math.max(0, s[key] || 0);
    return { key, n, label: n > 0 ? `${n} ${key}` : "", title: `${n} analyst${n === 1 ? " rates" : "s rate"} it ${key}` };
  });
}
