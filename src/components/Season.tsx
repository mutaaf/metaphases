// 0155: the season scoreboard lives apart from the sheet-only depth widgets (Depth.tsx) so the macro strip can
// show it from the main bundle while the ticker sheet and its charts load on demand.
import { useMemo } from "react";
import { seasonScore } from "../../shared/depth";
import { useCalendar } from "../lib/api";
import { failedDays, missingDays } from "../lib/partial";
import { coveredSince, goneDaysOf, missesSeasonStart } from "../../shared/feedHorizon";
import { curOf, reitOf, UNIVERSE } from "../lib/data";
import { addDays, fmtShort, todayISO } from "../lib/dates";
import { pct } from "../lib/format";
import { Skeleton, Term } from "./bits";

// ── Season scoreboard ──────────────────────────────────────────────────
const SP_COUNT = Object.values(UNIVERSE).filter((c) => c.sp).length;

export function useSeason() {
  const today = todayISO();
  const from = addDays(today, -42);
  const { data, loading, error } = useCalendar(from, today);
  const season = useMemo(() => (data ? seasonScore(data.events, (s) => !!UNIVERSE[s]?.sp, SP_COUNT, from, today, curOf, reitOf) : null), [data]);
  // Days of the window that didn't load: the reported share is then only a floor, and the rates cover what loaded (0026).
  const missing = useMemo(() => (data ? missingDays(data.warnings ?? [], from, today, data.loadingDays).length : 0), [data]); // 0198: still loading counts as missing
  // 0131: some of those days loaded their rows but not every report's figures (0129): they "didn't fully load".
  const partFigures = useMemo(() => (data ? missingDays(data.warnings ?? [], from, today).length > failedDays(data.warnings ?? [], from, today).length : false), [data]);
  // 0118: the window's days the feed no longer has; the numbers then count reports from `since` on, and say so.
  // Only when nothing before that day is counted (a colo's kept copy of an older day would be), or the date would
  // claim a narrower window than the numbers use (0118 review); the "at least" floor holds either way.
  const since = useMemo(() => {
    if (!data) return null;
    const s = coveredSince(goneDaysOf(data.warnings ?? []).filter((d) => d >= from && d <= today));
    return s && !data.events.some((e) => e.eA != null && e.d >= from && e.d < s) ? s : null;
  }, [data]);
  const gone = useMemo(() => (data ? goneDaysOf(data.warnings ?? []).filter((d) => d >= from && d <= today).length : 0), [data]);
  // 0126: the count starts after the season opened (the banks and mega-caps aren't in it), so its share of the
  // S&P 500 isn't the season's share: show the count and its start instead of a %.
  const countFrom = since ?? from;
  const noShare = missesSeasonStart(countFrom, today);
  return { season, missing, partFigures, since, gone, countFrom, noShare, loading, error };
}

const daysWord = (n: number) => `${n} trading day${n === 1 ? "" : "s"}`;

export function SeasonScoreboard({ slim }: { slim?: boolean }) {
  const { season, missing, partFigures, since, gone, countFrom, noShare, loading } = useSeason();
  const notLoaded = partFigures ? "didn't fully load" : "didn't load";
  // With a coverage date, the days before it are already said; only other missing days still need "partial".
  const busyFrom = since ? gone : 0;
  // Days that didn't load for another reason (a busy service), beyond the ones before `since`.
  const sinceNote = since ? `reports since ${fmtShort(since)} (our data feed keeps about a month)` : null;
  const floor = missing > 0 ? "at least " : "";
  // A count since `countFrom` is a floor only when a day after it didn't load (busy), not for the dropped days before it.
  const countFloor = missing > busyFrom ? "at least " : "";
  if (loading && !season) return slim ? null : <Skeleton h={90} />;
  if (!season) return null;
  if (slim) {
    if (!season.enough) return null;
    return (
      <div className="season-slim">
        <span className="eyebrow">Earnings season</span>
        {!noShare && <span className="season-bar" aria-hidden><i style={{ width: `${season.reportedPct}%` }} /></span>}
        <span>{noShare
          ? <span title={sinceNote ?? undefined}><b>{countFloor}{season.reported}</b> S&P 500 reports since {fmtShort(countFrom)}</span>
          : <><b>{floor}{season.reportedPct}%</b> of the S&P 500 reported</>} · <b>{season.epsBeatPct}%</b> beat on EPS · median <Term k="surprise">surprise</Term> <b>{pct(season.medianSurprise)}</b>{since && !noShare && <span className="muted season-partial" title={sinceNote!}> · counting since {fmtShort(since)}</span>}{missing > busyFrom && <span className="muted season-partial"> · partial: {daysWord(missing - busyFrom)} {notLoaded}</span>}</span>
      </div>
    );
  }
  return (
    <section className="card season">
      <h4 className="eyebrow">Earnings season scoreboard · S&P 500 · {fmtShort(noShare ? countFrom : season.from)}–{fmtShort(season.to)}</h4>
      {!season.enough ? (
        missing > 0
          ? <p className="muted season-partial">Partial: {daysWord(missing)} of this window {notLoaded}, so we're not showing season numbers yet.</p>
          : noShare
          ? <p className="muted">Only {season.reported} index members have reported since {fmtShort(countFrom)}, too few to show season numbers.</p>
          : <p className="muted">Too early in the season: only {season.reported} index members have reported in this window.</p>
      ) : (
        <>
          {noShare
            ? <p className="season-partial notice notice-warn">These numbers count {since ? sinceNote : `reports since ${fmtShort(countFrom)}`}. The season opens with the big banks about two weeks after a quarter ends, so its earlier reports aren't in these numbers, and a share of the S&P 500 would leave them out.{missing > busyFrom && ` Also, ${daysWord(missing - busyFrom)} ${notLoaded}, so at least this many have reported.`}</p>
            : since
            ? <p className="season-partial notice notice-warn">Partial: these numbers count {sinceNote}, so at least this many have reported and the rates cover only those reports.</p>
            : missing > 0 && <p className="season-partial notice notice-warn">Partial: {daysWord(missing)} {notLoaded}, so at least this many have reported and the rates cover only the reports that loaded.</p>}
          {!noShare && <div className="season-track"><i style={{ width: `${season.reportedPct}%` }} /><span>{floor}{season.reported} of {season.members} reported</span></div>}
          <div className="season-stats">
            {noShare
              ? <div><span className="eyebrow">Reports</span><b>{countFloor && <small className="season-floor">at least </small>}{season.reported}</b><small className="muted">since {fmtShort(countFrom)}</small></div>
              : <div><span className="eyebrow">Reported</span><b>{floor && <small className="season-floor">at least </small>}{season.reportedPct}%</b></div>}
            <div><span className="eyebrow"><Term k="eps">EPS</Term> beat rate</span><b>{season.epsBeatPct ?? "—"}%</b></div>
            <div><span className="eyebrow"><Term k="revenue">Revenue</Term> beat rate</span><b>{season.revBeatPct != null ? `${season.revBeatPct}%` : "—"}</b>{season.revExcluded > 0 && <small className="muted rev-excluded">{season.revExcluded} <Term k="revbasis">can't compare</Term></small>}</div>
            <div><span className="eyebrow">Median <Term k="surprise">surprise</Term></span><b>{pct(season.medianSurprise)}</b></div>
          </div>
          <p className="muted small">Counts each index member's latest report {noShare ? `since ${fmtShort(countFrom)}` : "in the last six weeks (our free data window)"}, judged against the estimate as it stood before each report wherever we have it. Historically, roughly three in four companies beat EPS estimates in a typical quarter.</p>
        </>
      )}
    </section>
  );
}
