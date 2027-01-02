// 0007: report dates the company hasn't confirmed.
//
// Finnhub's calendar mixes dates a company has announced with its own projections, and doesn't say which is
// which. Two signals mark a projection:
//   1. no session (`hour` blank): a company announcing its date almost always names the time too;
//   2. more than CONFIRM_HORIZON_DAYS ahead: companies typically announce two to three weeks before the report,
//      so a date further out (GOOGL "Tue, Feb 2 · after close", 93 days ahead) is the feed's guess even when the
//      feed carries a session (critique 2026-11-01-0506 #3).
// A date from data/date-overrides.json (the company's own announcement, `o` / `source`) is always confirmed,
// with or without a session (QXO's 8-K named the day only). A date that has arrived is not called projected:
// the report-day states (0039) and the overdue / closed-day states (0038, 0045) speak for those. The one
// exception is a calendar row the feed projects onto a market holiday (`c`, 0064): projected whatever its session.

/** Days ahead beyond which a feed date is treated as projected (see above). */
export const CONFIRM_HORIZON_DAYS = 21;

const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** True when `date` is the data feed's projection rather than a date the company has announced. */
export function isProjected(r: { date: string; session: string; source?: string | null }, today: string): boolean {
  if (r.source || !r.date || r.date <= today) return false;
  if (!r.session) return true;
  return dayNum(r.date) - dayNum(today) > CONFIRM_HORIZON_DAYS;
}

/**
 * 0251 (bounce 1): a feed date is dated only on evidence. A session alone is not evidence inside the confirm horizon:
 * Finnhub carries timed placeholders for companies that announce about ten days ahead (J.B. Hunt "Wed, Jan 13 after the
 * close" and Intel "Wed, Jan 20 after the close", neither announced, both habitual Thursday reporters). Before the report
 * day a feed row (no company `source`) reads as dated only when Nasdaq's calendar, a second current source, lists it on
 * that same day (`nasdaqSameDay`), and then only inside the horizon and with a session (`isProjected`). Otherwise it is
 * projected: "expected around … (not yet confirmed)". Nasdaq not answering fails closed to projected. One rule for the
 * calendar row (`eventProjected`), the sheet's `next.projected` and the ICS (worker), so every surface agrees.
 */
export function isUnconfirmed(r: { date: string; session: string; source?: string | null }, today: string, nasdaqSameDay: boolean): boolean {
  if (r.source || !r.date || r.date <= today) return false;
  return !nasdaqSameDay || isProjected(r, today);
}

/** A calendar row Nasdaq lists on its own day: the same day and time (`x: "agree"`), the same day at a contested time
 *  (`differs` with no other day), or a session Nasdaq's day gave (`hs: "n"`, the 0104 lead, unless a check says otherwise). `xf` sits on Nasdaq's day
 *  over the feed's and is its own case. */
export const listedSameDay = (e: { d: string; x?: string; xd?: string; hs?: string }) =>
  e.x === "agree" || (e.x === "differs" && (!e.xd || e.xd === e.d)) || (e.hs === "n" && !e.x);

/** The calendar row form (`d`, `h`, `o`). */
export const eventProjected = (e: { d: string; h: string; o?: string; fh?: string; c?: string; xf?: 1; hb?: 1; hs?: string; x?: string; xd?: string }, today: string) => !!e.c || (!!e.xf && !e.o) || isUnconfirmed({ date: e.d, session: e.hb ? "" : e.fh || e.h, source: e.o }, today, listedSameDay(e));
// `hb` (0207): the feed gave no time and the company's filings filled the usual one (`hs: "h"`): the blank feed time is
// still the evidence that the date is a projection, so the filled session never makes the row read as confirmed.
// `fh` (0062): a row whose session the two calendars contest shows h "" but still carries the feed's session,
// and both feeds agree on its date, so it isn't a projection for want of a time.
// `c` (0064): a row the feed projects onto a market holiday is never a dated report, session or not, and
// stays projected on the holiday itself (VEEV "after close" on Thanksgiving).
// `xf` (0099): a row placed on Nasdaq's day over the feed's timeless projection is still unconfirmed.
