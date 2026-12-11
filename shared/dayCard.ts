// 0009: the shareable day card. `/d/YYYY-MM-DD` (and the drawer's `?day=` link) unfurl with an image listing the day's
// five biggest reporters by market cap, each with its phase glyph, and how many S&P 500 companies report. The worker
// rasterizes this SVG to PNG at `/og/d/YYYY-MM-DD.png`. Same rows and order as the unfurl text (`dayShareText`).
import type { EarningsEvent, Session } from "./types";
import { eventProjected } from "./projected";
import { phaseGlyph, xml } from "./depth";
export { isRealDay, SHARE_DAY } from "./dayPath";

/** "Thursday, December 10" for a YYYY-MM-DD day (UTC noon, so it's the same day in every time zone); the year is added
 *  when it isn't `today`'s ("Tuesday, January 12, 2027"). */
export const dayLabel = (day: string, today?: string) => new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(today && today.slice(0, 4) !== day.slice(0, 4) ? { year: "numeric" } : {}), timeZone: "UTC" });

/** Days back / ahead a day card is drawn for. The feed's history reaches back about a month, so an older day would read
 *  as "quiet" when it wasn't; and every card costs a calendar read and a render, so far-off dates get the site card. */
export const DAY_CARD_BACK = 35;
export const DAY_CARD_AHEAD = 365;
const dn = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;
/** True when `day` is inside the window a day card (and the unfurl's count) is drawn for. */
export const dayCardInRange = (day: string, today: string) => dn(day) >= dn(today) - DAY_CARD_BACK && dn(day) <= dn(today) + DAY_CARD_AHEAD;

export interface DayCardRow { symbol: string; name: string; session: Session }
export interface DayCardData { label: string; holiday: string | null; rows: DayCardRow[]; total: number; sp500: number }

/**
 * The card's data from the unfurl's dated rows (already sorted, popular first, then by market cap). The five shown are
 * the biggest by market cap. A date the company hasn't confirmed (projected, or contested by Nasdaq) is drawn with
 * the dashed "time not confirmed" ring, never a session.
 */
export function dayCardData(label: string, holiday: string | null, evs: EarningsEvent[], today: string, info: (s: string) => { n?: string; mc?: number; sp?: boolean } | undefined): DayCardData {
  const top = [...evs].sort((a, b) => (info(b.s)?.mc ?? 0) - (info(a.s)?.mc ?? 0)).slice(0, 5);
  return {
    label, holiday, total: evs.length,
    sp500: evs.filter((e) => info(e.s)?.sp).length,
    rows: top.map((e) => ({ symbol: e.s, name: info(e.s)?.n ?? e.s, session: e.x === "differs" || eventProjected(e, today) ? "" : e.h })),
  };
}

/** The headline under the date: how many report, and how many of them are S&P 500 companies. */
export function dayCardLine(d: DayCardData): string {
  if (d.holiday) return d.total ? `Market closed (${d.holiday}) · ${d.total} company-dated` : `Market closed for ${d.holiday}`;
  if (!d.total) return "A quiet day: no report we follow";
  return `${d.total} ${d.total === 1 ? "report" : "reports"} · ${d.sp500 ? `${d.sp500} in the S&P 500` : "none in the S&P 500"}`;
}

export function dayCardSvg(d: DayCardData): string {
  const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const rows = d.rows.map((r, i) => {
    const y = 350 + i * 50;
    return phaseGlyph(r.session, 96, y - 12, 15, "#2346d8") +
      `<text x="128" y="${y}" font-family="Schibsted Grotesk" font-weight="800" font-size="34" fill="#111114">${xml(r.symbol)}</text>` +
      `<text x="300" y="${y}" font-family="Schibsted Grotesk" font-weight="700" font-size="28" fill="#3b3a37">${xml(short(r.name, 40))}</text>`;
  }).join("\n");
  const more = d.total > d.rows.length ? `<text x="1124" y="550" text-anchor="end" font-family="Martian Mono" font-size="17" letter-spacing="3" fill="#7d796f">+${d.total - d.rows.length} MORE</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#edeae2"/>
<rect x="28" y="28" width="1144" height="574" fill="none" stroke="#111114" stroke-width="2"/>
<g transform="translate(76 78)"><circle cx="15" cy="15" r="12.5" fill="none" stroke="#2346d8" stroke-width="2.6"/><path d="M15 2.5a12.5 12.5 0 0 1 0 25a7.6 12.5 0 0 1 0-25z" fill="#2346d8"/></g>
<text x="120" y="102" font-family="Martian Mono" font-size="18" letter-spacing="4" fill="#111114">METAPHASES · WHO REPORTS</text>
<text x="72" y="200" font-family="Schibsted Grotesk" font-weight="900" font-size="72" letter-spacing="-2" fill="#111114">${xml(d.label)}</text>
<text x="78" y="262" font-family="Instrument Serif" font-style="italic" font-size="46" fill="#2346d8">${xml(dayCardLine(d))}</text>
<line x1="76" y1="296" x2="1124" y2="296" stroke="#c6c0b1" stroke-width="2"/>
${rows}
${more}
<text x="1124" y="588" text-anchor="end" font-family="Martian Mono" font-size="16" letter-spacing="3" fill="#2346d8">MUTAAFAZIZ.COM/METAPHASES</text>
</svg>`;
}
