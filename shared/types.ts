// Shapes shared by the Worker API and the React client.

export type Session = "bmo" | "dmh" | "amc" | "";

/** One earnings event on the calendar (compact keys keep month payloads small). */
export interface EarningsEvent {
  s: string; // symbol
  d: string; // YYYY-MM-DD
  h: Session;
  q: number;
  y: number;
  eE: number | null; // EPS estimate
  eA: number | null; // EPS actual
  rE: number | null; // revenue estimate
  rA: number | null; // revenue actual
  t: 0 | 1; // 1 = in the curated Metaphases universe, 0 = large untracked reporter
  o?: string; // the company's announcement URL when its date overrides Finnhub's (data/date-overrides.json)
  c?: string; // a projected date on an NYSE holiday ("Thanksgiving"): not a real date yet (0045)
  /** 0072: the feed's projected day passed with no results from either feed and the company's last report is a quarter back: it didn't report that day. Not a dated report (`splitClosed`). */
  od?: true;
  /** 0080: with `od`, the feed had figures for this day that the company's report history says never came out; they're withheld (eA/rA null). */
  pf?: 1;
  /** 0080: a past row with figures whose day Nasdaq's calendar doesn't list the company on; the calendar checks its report history (`needsFiguresCheck`). */
  nx?: 1;
  /** 0041: the company's report history (Nasdaq) dates its report on exactly this row's day, so of two twin rows this is the one that happened. */
  nd?: 1;
  /** 0076: the feed's day, when the company's report history moved this past row to the day it actually reported (`d`). */
  fd?: string;
  /** 0158: a company-dated row's feed day, when the company's date moved it: the day whose pre-report snapshot (`EST`, 0035) holds its estimate. */
  sd?: string;
  /** After the print, where eE/rE came from (0035): "s" = our pre-report snapshot of Finnhub's estimates, "n" = Nasdaq's pre-report EPS consensus. Absent = Finnhub's current figure, which may have been revised toward the actual. */
  pr?: "s" | "n";
  /** 0097: the currency of this row's EPS pair when it isn't the company's: a non-dollar company-dated row filled with Nasdaq's own dollars-per-ADR pair (PDD). Absent = the company's estimate currency. */
  ec?: "USD";
  /** 0140: the currency `eA`/`rA` are in when it isn't the estimates' (VinFast: dong actuals beside a dollar consensus). "" = not dollars, currency unknown. Never a beat or a miss. */
  ac?: string;
  /** 0125: `eE`/`eA` are Nasdaq's pair (`pr: "n"`), which replaced a feed estimate on another basis (ZS: Finnhub's adjusted $1.19 against Nasdaq's $0.12 GAAP-style consensus), so the pair isn't the bar the Street set: never a Beat or a Miss ("basis differs", as the sheet says). */
  ob?: 1;
  /** 0148: the row came from Nasdaq's per-date calendar because the feed had dropped this past day: Nasdaq's estimate and judged actual (`pr: "n"`), no revenue, session unknown unless Nasdaq gives one. */
  ns?: 1;
  /** 0243: `eE`/`rE` are a dated consensus from `data/est-snapshots.json` (the day it was read), not a live read: a company-dated row the feed has no estimate for while Nasdaq's calendar isn't answering. */
  ez?: string;
  /** 0049: Nasdaq's pre-report EPS consensus when `eE` is on another basis from `eA` (REIT FFO vs GAAP EPS) and Nasdaq's is on the actual's. Judge with `epsVerdict`. */
  nE?: number;
  /** 0058: Nasdaq's actual for the quarter when `eE` is Nasdaq's (`pr: "n"`) and its actual differs from `eA`; null = Nasdaq has none, so the pair isn't judged. Judge with `epsVerdict`. */
  nA?: number | null;
  /** 0162: the company's release prints this diluted EPS, while `eA` is the like-for-like figure the estimate is set on
   *  (Costco $5.66 printed, $4.93 excluding one-time items, `data/settled-figures.json`). Shown, never graded. */
  pA?: number;
  /** 0195: the company prints no figure for this quarter (`data/settled-figures.json` `unprinted`): `eA`/`eE`/`rA` are null
   *  on purpose, and the row says so instead of "No figures yet". */
  np?: 1;
  /** 0015, the next 14 days: how Nasdaq's per-day calendar compares. "agree" = same day; "differs" = another day or session (`xd`/`xh` say which); "unknown" = Nasdaq doesn't list it. Absent = not checked. */
  x?: "agree" | "differs" | "unknown";
  /** Nasdaq's day on `differs`. */
  xd?: string;
  /** Nasdaq's session, when it gives one. */
  xh?: Session;
  /** 0050: the session came from Nasdaq's day calendar (the feed left it blank); expected, not the company's word. 0184: "h" = the company's usual time, from its own recent results 8-Ks (`applyFiledHabit`), over the feed's placeholder; not its word either. */
  hs?: "n" | "h";
  /** 0207: with `hs: "h"`, the feed gave this row no time at all; the session is the filed habit. The date stays projected (`eventProjected`). */
  hb?: 1;
  /** 0062, client side: the feed's session on a row whose time the two calendars contest (`h` is then ""). 0104, from the worker: the feed's session when Nasdaq's leads (`h`, `hs: "n"`). */
  fh?: Session;
  /** 0099: the row sits on Nasdaq's day and session (`leadRows`) because the feed's was a timeless projection; `xd` is then the feed's day. */
  xf?: 1;
  /** 0114: the row's day couldn't be checked against Nasdaq on this read, so the feed's session (`fh`) is held back (`h` ""): Time TBD until the re-read. */
  hu?: 1;
  /** 0129: a past company-dated row whose figures couldn't be read on this request (a warning names its day): "Figures didn't load", never "No figures yet". */
  fu?: 1;
  /** 0201: `eA` (and `eE` where the row had none) is Finnhub's actual for the quarter (`/stock/earnings`), because Nasdaq had no figures for this company-dated row a trading day after the report. A settled figure always replaces it. */
  fa?: 1;
}

export interface CalendarResponse {
  from: string;
  to: string;
  events: EarningsEvent[];
  asOf: string;
  /** Real failures only ("Couldn't load <day>"): the client says so and quietly retries (0026). */
  warnings: string[];
  /** Overseas names whose dates haven't been checked yet (0024): progress, not a failure (0047). */
  pending?: number;
  /** 0015: weekdays in the next 14 whose Nasdaq cross-check couldn't load. Not a failure: the dates are Finnhub's as before. */
  unchecked?: number;
  /** 0061: the requested days, inside that window, not compared yet. The client shows "still checking" and asks again. */
  uncheckedDays?: string[];
  /** 0114 bounce 3: a window day is missing or stale; the client asks `/api/xcheck/fill` (its own invocation) to fetch it. */
  fill?: 1;
  /** 0198: days the feed refused on this read that have nothing to show yet. Not a failure until the client's last
   *  quiet re-read (`_r=2`) still can't load them; until then they read "loading", never "no reports" or "didn't load". */
  loadingDays?: string[];
  /** 0177 bounce 1: days this read found uncached and read ahead of the shared lookups (so the colo warms). The client
   *  reads once more, quietly, a few seconds later; the next answer is the warm one. */
  warming?: string[];
  /** 0177 bounce 1: per "Couldn't load" day, what refused it: "subrequests" (the invocation's 50), "feed <status>",
   *  "unconfirmed" (an empty day the week couldn't re-check), "error". Diagnostics; never shown. */
  causes?: Record<string, string>;
}

export type Grade = "A+" | "A" | "A-" | "B+" | "B" | "B-" | "C+" | "C" | "C-" | "D" | "F";

export interface Factor {
  key: string;
  label: string;
  score: number | null; // 0-100
  grade: Grade | null;
  why: string; // plain-English explanation
  inputs: { label: string; value: string; term?: string }[];
}

export interface Reaction {
  date: string;
  session: Session;
  period: string;
  epsE: number | null;
  epsA: number | null;
  surprisePct: number | null;
  move: number | null; // % price move across the print
  /** 0049: the actual isn't on the estimate's basis (FFO vs GAAP, per ADR vs per share, GAAP vs adjusted): no surprise, not counted in the beat rate. */
  basis?: "differs";
  /** 0100: the estimate and actual are in this currency (the calendar's pair for a non-dollar reporter), not US dollars. The move is always the dollar share's. */
  cur?: string;
  /** 0100: why `basis` is set: "fx" = Nasdaq's newest dollar actual doesn't match the company's own figure converted to dollars. */
  why?: "fx";
  /** 0162: the release's printed diluted EPS when `epsA` excludes one-time items it names (`excludes`). Never graded. */
  printed?: number;
  excludes?: string;
  /** 0195: the company prints no figure for this quarter; its reason in plain words. `epsA`/`epsE` are null. */
  unprinted?: string;
}

export interface TickerResponse {
  symbol: string;
  profile: { name: string; logo: string; industry: string; country: string; web: string; marketCap: number | null; /** Currency of marketCap, not the reporting currency: USD for a tracked company (universe `mc`, 0042); else resolved from the listing by `capCurrency` (0106: an ADR's cap is USD). "USD" when marketCap is null. */ currency?: string; /** 0073: the close `marketCap` is at (a tracked cap scaled to the last close, else the stored cap's own day). Absent for Finnhub's current figure. */ capAt?: string; exchange: string; ipo: string } | null;
  /** 0224: `stale` = the last trade (`asOf`) is more than 5 trading days old (or the company stopped trading): shown as "Last trade <date>", never with a change %. */
  quote: { price: number; change: number; changePct: number; prevClose: number; asOf: number; stale?: true } | null;
  next: { date: string; session: Session; quarter: number; /** Finnhub's fiscal year: a matching key, never shown (0053). */ year: number; /** 0053: YYYY-MM the quarter ends in (Nasdaq's fiscal month, counted from its newest report), for `quarterLabel`. */ periodEnd?: string; epsE: number | null; revE: number | null; /** ISO code of epsE/revE. "" = not dollars, currency unknown. */ currency?: string; /** The company's announcement URL when its date overrides Finnhub's. */ confirmed?: string; /** Projected onto a closed-market day (holiday name or "a weekend"): not a real date yet (0045). */ closed?: string; /** 0038: this quarter's projected date passed with no results and no new date is known. `date` is the passed date, or "" if the feed never had one. */ overdue?: true; /** 0182: the feed has no row for this quarter (it skips to the next one) and its usual report day is still ahead: no date is known (`date: ""`). `around`: when the company reported the same quarter a year earlier ("mid-January"), `lastYear` that day. */ undated?: true; around?: string; lastYear?: string; /** 0185: undated because the feed's projection came weeks before the company's usual day for this quarter (`shared/sameQuarter.ts`), not because the feed skips it. */ early?: 1; /** 0215: undated because the feed has no row for the company at all (not because it skips the quarter). */ feedless?: 1; /** 0039: the session has passed (today, or within the grace day) and no figures are in yet. 0083: "checking" = the same, but Nasdaq's calendar couldn't be compared yet, so the feed's day may not be the report day (never "results expected"). */ status?: "results-pending" | "checking"; /** 0015: Nasdaq's per-day calendar lists this report on another day or session (`date`/`session` say which). The feed's date stays; the sheet calls it unconfirmed. */ nasdaq?: { date: string; session: Session }; /** 0007: the date is the feed's projection (no session, or more than 21 days ahead), not the company's (`shared/projected.ts`). */ projected?: true; /** 0114: projected only because Nasdaq's day (inside the 14-day window) couldn't be read on this request: the time is being checked, not "not yet confirmed". Re-read in 30 s. */ unchecked?: true; /** 0050: the session is Nasdaq's (the feed left it blank, the company hasn't said): expected, not confirmed. 0086: "h" = a projected report shown at the company's usual time (its last report's session, backed by its past moves) instead of the feed's contradicting one. */ hs?: "n" | "h"; /** 0091: the session is unknown (`session: ""`), but the stock's past moves settle when the company usually reports (3 of the last 4). A habit, never the company's announcement: shown as "Time not announced · usually …". */ usual?: "bmo" | "amc"; /** 0091: the company's conference-call time in its own words ("3:30 p.m. CT"), from its notice. 0108: a call outside market hours also settles `session` (`callSession`). */ call?: string; /** 0099: Nasdaq's listing leads (`shared/leadDay.ts`): `date`/`session` are Nasdaq's (`hs: "n"`), still unconfirmed, and this is the day our data feed projects (with no time). */ feedDay?: string; /** 0104: Nasdaq's session leads (`session`, `hs: "n"`) because every recent report moved on it; this is the data feed's contradicting session for the same day. */ feedSession?: "bmo" | "amc"; /** 0183: the company's own results 8-Ks back the leading session (not the stock's moves). */ leadFiled?: 1; /** 0049: a REIT, whose own measure is FFO: the feed's EPS estimate isn't the bar it reports against, so it isn't quoted. */ epsBasis?: "ffo"; /** 0140: the currency of the quarterly figures from the company's filings when it isn't `currency` (VinFast: dollar estimates, dong filings). */ reportCurrency?: string; /** 0136: last quarter's actual on `epsE`'s basis (Finnhub's), set only when it differs from `history[0].epsA` (Nasdaq's). */ lastA?: number; /** 0149: `epsE` is on `est` basis while the company headlines `headline` (`data/eps-basis.json`, checked against its release). */ estBasis?: { est: "gaap" | "adjusted"; headline: "gaap" | "adjusted" }; /** 0191: `epsE` is Nasdaq's day-calendar consensus: the feed has no estimate (nor row) for this company-dated report. No revenue estimate comes with it. */ estFrom?: "nasdaq" | "seed"; /** 0243: with `estFrom: "seed"`, the day the consensus was read (`data/est-snapshots.json` `at`): shown, never as live. */ estAsOf?: string; /** 0191 bounce 1: no estimate because Nasdaq's day calendar (the only source for this report) couldn't be read and none was remembered: the sheet says so instead of a bare "—". */ estMissing?: "unreached" } | null;
  /** 0039: a report that came out today or in the last day or two, before Nasdaq's history catches up. `epsE`/`epsA` are in `currency`. */
  justReported?: { date: string; session: Session; quarter: number; /** A matching key, never shown (0053). */ year: number; /** 0053: see `next.periodEnd`. */ periodEnd?: string; epsE: number | null; epsA: number | null; currency?: string; /** 0140: the currency `epsA` is in when it isn't `currency` (never graded). */ ac?: string; /** 0049: Nasdaq's consensus on the actual's basis when `epsE` isn't. */ nE?: number; /** 0058: Nasdaq's actual on `epsE`'s basis (see EarningsEvent.nA). */ nA?: number | null; /** 0049: a REIT (judge with `epsVerdict({ reit })`). */ reit?: true; /** 0141: both figures are Nasdaq's own row for the quarter (no feed row): judged as one source (0094), as its history row is. */ same?: "nasdaq"; /** 0158: the pair is Nasdaq's and the feed's estimate isn't its figure, with no pre-report snapshot (the calendar row's `ob`): never graded ("Different basis"). */ ob?: 1; /** 0149: see `next.estBasis`: `epsE` was on this basis. */ estBasis?: { est: "gaap" | "adjusted"; headline: "gaap" | "adjusted" }; /** 0162: the release's printed diluted EPS when `epsA` (graded) excludes one-time items, and what it excludes. */ printed?: number; excludes?: string };
  compass: { score: number | null; grade: Grade | null; factors: Factor[] };
  setup: { score: number | null; grade: Grade | null; factors: Factor[]; trend: string; rsi: number | null; atrPct: number | null; from52wHigh: number | null };
  history: Reaction[];
  expectedMove: number | null; // mean |move| across recent prints
  /** 0060: the two calendars give the next report different sessions, so past moves aren't measured on either feed's word. `session` is the one the stock's own moves point to ("" = no clear answer: every move reads "—"). */
  /** 0183: `filed` = the company's own results 8-Ks settled `session` for its recent reports (not the moves). */
  moveSession?: { feed: Session; nasdaq: Session; session: Session; filed?: 1 };
  /** 0151: `inLine` = reports within half a percent of the estimate (the chips' rule), counted in `total` but neither a beat nor a miss. */
  beatRate: { beats: number; total: number; inLine?: number; /** 0169: with a single graded report, how many recent reports the history lists with a result. */ of?: number; /** 0157: the record is the reports before the one out on this day, which the history doesn't list yet. */ before?: string } | null;
  street: { buy: number; hold: number; sell: number; period: string; buyPctChange3m: number | null } | null;
  spark: number[]; // ~6 months of closes
  /** ~1 year of daily closes, downsampled to ≤ 260 points, with 50/200-day averages aligned to the same points. */
  chart: { t: number[]; c: number[]; s50: (number | null)[]; s200: (number | null)[] } | null;
  /** Last ≤ 8 fiscal quarters from Finnhub's free quarterly series (oldest first). rev ≈ salesPerShare × shares. */
  quarters: Quarter[];
  read: string[]; // plain-English bullets
  /** 0163: the company changed its fiscal year, so the feed's old-habit projection was left out and no next report is dated. `source`: the filing (data/fiscal-changes.json). */
  fiscal?: { note: string; source?: string };
  /** 0224: the company stopped trading on `day` (acquired, delisted, deregistered: `next` is null), or now trades as `to` (data/delisted.json, from EDGAR). `note` says which in plain words. */
  gone?: { note: string; day?: string; to?: string };
  warnings: string[];
}

export interface Quarter {
  period: string; // fiscal quarter end, YYYY-MM-DD
  eps: number | null; // GAAP EPS
  rev: number | null; // approximate revenue in dollars
  gm: number | null; // gross margin, %
  om: number | null; // operating margin, %
}

export interface MacroEvent {
  key: string;
  name: string;
  date: string;
  kind: "jobs" | "inflation" | "fed" | "growth" | "consumer";
  blurb: string;
}

export interface MoodComponent {
  key: string;
  label: string;
  score: number; // 0 fear … 100 greed
  reading: string;
  why: string;
}

export interface MacroResponse {
  events: MacroEvent[];
  mood: { score: number; label: string; components: MoodComponent[]; history: number[] } | null;
  holidays: { date: string; name: string }[];
  /** 0166: the last date FRED's release schedule reaches (FOMC excluded); null when any FRED read failed. */
  knownThrough?: string | null;
  asOf: string;
  warnings: string[];
}
