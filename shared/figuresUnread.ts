// 0129: a past company-dated row (`o`) gets its figures from Nasdaq (the day calendar, 0097, or the report history,
// settlePast). On a cold colo those reads come last in an invocation that has already spent its 50 subrequests, and
// a refused read looks like a miss, so the row came back bare with no warning and the day view said "No figures yet"
// under a week-old report. A row whose figure source couldn't be read is marked `fu` and its day named in a warning,
// so the client says the figures didn't load and quietly asks again (0026), never that there are none.

/** The key `unreadFigureRows` collects: one company-dated row whose Nasdaq evidence couldn't be read. */
export const unreadKey = (s: string, d: string) => `${s}|${d}`;

/** Deliberately not "Couldn't load <day>": the day's rows did load (the client would call the whole day missing). */
export const figuresWarning = (day: string) => `Figures for ${day} didn't load — showing the rest.`;
export const isFiguresWarning = (w: string) => /^Figures for \d{4}-\d{2}-\d{2} didn't load/.test(w);

interface Row { s: string; d: string; eA: number | null; rA: number | null; o?: string; c?: string; fu?: 1 }

/**
 * Marks every row still bare after all of the calendar's steps whose evidence couldn't be read (`unread`, key →
 * whether to warn), and returns the warning for each of their days. A row that filled some other way (the history, a
 * neighbour, a settled entry) is left alone, as is one whose source answered with nothing (a genuine "no figures
 * yet"). A row Nasdaq itself failed (`false`: an error answer) is still marked, so it never reads "No figures yet",
 * but warns nothing: a Nasdaq outage isn't the calendar being busy, and asking again won't help (0047, 0072).
 */
export function markUnreadFigures<T extends Row>(events: T[], unread: ReadonlyMap<string, boolean>, today: string): { events: T[]; warnings: string[] } {
  if (!unread.size) return { events, warnings: [] };
  const days = new Set<string>();
  let marked = false;
  const out = events.map((e) => {
    const loud = unread.get(unreadKey(e.s, e.d));
    if (!e.o || e.c || (e as { np?: 1 }).np || e.d >= today || e.eA != null || e.rA != null || loud == null) return e;
    marked = true;
    if (loud) days.add(e.d);
    return { ...e, fu: 1 as const };
  });
  return marked ? { events: out, warnings: [...days].sort().map(figuresWarning) } : { events, warnings: [] };
}
