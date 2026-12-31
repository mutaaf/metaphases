// 0205: the pure half of `npm run settle:habits` (scripts/settle-habits.ts). EDGAR (data.sec.gov) is never a runtime
// host: the script reads it offline and commits what it settles to data/settled-sessions.json, where `validateSettled`
// re-checks every entry against the 0127 rule. This file turns one company's submissions JSON into the reports its
// results 8-Ks (item 2.02) settle, and reads a same-day call time out of the results press release (exhibit 99.1),
// which the rule needs before an evening 8-K settles "after the close" (HP: evening 8-K, next-morning call).
import { CALL, callSession } from "./dateOverrides";
import { LATE_ACCEPT_MIN, entrySession, etClock, filingSession, type SettledSession } from "./settledSessions";
import { cmp } from "./clock";

/** How many recent results 8-Ks a habit reads (the 0127 rule: the last four quarters). */
export const HABIT_FILINGS = 4;
/** Only results filed within this many days count (four quarters and slack, as `filedHabitBefore`). */
export const HABIT_LOOKBACK_DAYS = 400;

export interface ResultsFiling {
  /** Accession number, "0000731766-26-000123". */
  filing: string;
  /** EDGAR's acceptanceDateTime, normalised to "YYYY-MM-DDTHH:MM:SSZ". */
  accepted: string;
  /** New York's calendar day of the acceptance: the report day. */
  day: string;
  /** Minutes past midnight, New York time. */
  min: number;
  primaryDocument: string;
  /** 0210: EDGAR's `filingDate`. A filing accepted after 5:30 p.m. ET is dated (and disseminated) the next business day. */
  filed?: string;
  /** 0239: EDGAR's `reportDate`, the 8-K's event date. With the release's own dateline it dates an evening release whose
   *  8-K came the next morning (`eveningRelease`). */
  reportDate?: string;
  /** 0206: the 8-K also carries item 1.01 (a material agreement): Meta's results with its charter agreement, or a deal
   *  8-K with preliminary figures (GameStop Aug 31, Plug Jul 13). See `sideFiling`. */
  agreement?: true;
}

const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** EDGAR's "2026-11-02T21:30:23.000Z" as the file's "2026-11-02T21:30:23Z". */
export const normAccepted = (s: string): string => s.replace(/\.\d+Z$/, "Z");

/** 8-K items that mark a deal, spin-off or delisting filing that merely carries item 2.02 along. 0206: not 1.01 on its
 *  own (a material agreement): Meta's Oct 21 results 8-K (1.01,2.02,8.01,9.01, ex. 99.1 "Meta Reports Third Quarter 2026
 *  Results") carried its Class C charter agreement. Honeywell's spin still drops on 2.01. */
const TRANSACTION_ITEMS = new Set(["1.02", "2.01", "3.01", "3.03"]);

/**
 * The newest `n` (default `HABIT_FILINGS`) results 8-Ks (form 8-K, item 2.02; never an 8-K/A, which re-files an old release) accepted
 * within `HABIT_LOOKBACK_DAYS` of `today`, newest first. A second results 8-K on the same New York day is the same report: the earliest counts.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resultsFilings(submissions: any, today: string, n: number = HABIT_FILINGS): ResultsFiling[] {
  const r = submissions?.filings?.recent;
  if (!r || !Array.isArray(r.form)) return [];
  // Review: the earliest results 8-K of a day is when the results were public (a later one that day is a supplement).
  const byDay = new Map<string, ResultsFiling>();
  for (let i = 0; i < r.form.length; i++) {
    if (r.form[i] !== "8-K") continue;
    const items = String(r.items?.[i] ?? "").split(",").map((x: string) => x.trim());
    // Review: item 2.02 rides along on deal and spin-off 8-Ks (Honeywell's Jun 29 spin: 1.01/2.01/2.02…); those aren't reports.
    if (!items.includes("2.02") || items.some((x) => TRANSACTION_ITEMS.has(x))) continue;
    const accepted = normAccepted(String(r.acceptanceDateTime[i] ?? ""));
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(accepted)) continue;
    const { day, min } = etClock(accepted);
    if (day > today || dayNum(today) - dayNum(day) > HABIT_LOOKBACK_DAYS) continue;
    const have = byDay.get(day);
    const agreement = items.includes("1.01");
    // 0206 review: on one day a plain results 8-K beats a deal 8-K (a 7 a.m. 1.01 filing mustn't make a 4 p.m. report "bmo").
    if (have && (have.agreement && !agreement ? false : !have.agreement && agreement ? true : have.accepted <= accepted)) continue;
    const filed = String(r.filingDate?.[i] ?? ""), reportDate = String(r.reportDate?.[i] ?? "");
    byDay.set(day, { filing: String(r.accessionNumber[i]), accepted, day, min, primaryDocument: String(r.primaryDocument?.[i] ?? ""), ...(/^\d{4}-\d{2}-\d{2}$/.test(filed) ? { filed } : {}), ...(/^\d{4}-\d{2}-\d{2}$/.test(reportDate) ? { reportDate } : {}), ...(agreement ? { agreement: true as const } : {}) });
  }
  return [...byDay.values()].sort((a, b) => cmp(b.day, a.day)).slice(0, n);
}

/**
 * 0206: the newest `n` results 8-Ks across several submissions files: a company that moved under a new holding company
 * (Exxon: ExxonMobil Holdings Corp, CIK 2115436, since mid-2026) filed its earlier results under the predecessor's CIK
 * (34088). One per New York day, the earliest; newest first. Each filing keeps the CIK it was filed under.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resultsFilingsAcross(subs: { cik: number; submissions: any }[], today: string, n: number = HABIT_FILINGS): (ResultsFiling & { cik: number })[] {
  const byDay = new Map<string, ResultsFiling & { cik: number }>();
  for (const { cik, submissions } of subs) {
    for (const f of resultsFilings(submissions, today, Number.MAX_SAFE_INTEGER)) {
      const have = byDay.get(f.day);
      if (!have || f.accepted < have.accepted) byDay.set(f.day, { ...f, cik });
    }
  }
  return [...byDay.values()].sort((a, b) => cmp(b.day, a.day)).slice(0, n);
}

/**
 * 0206: an 8-K whose item 2.02 says it furnishes only *preliminary* or *expected* results ahead of the release (Nike's
 * Jun 23 CFO-transition 8-K: "certain preliminary information regarding its expected financial results for the fiscal
 * quarter ended May 31"; the results came Jun 30). `text` is the 8-K's primary document as plain text; only the item 2.02
 * paragraph's first sentence decides. The script only asks it of a 2.02 filed within a quarter of another one, and drops
 * it only when that other one isn't preliminary too.
 */
export function preliminaryOnly(text: string, filedDay?: string): boolean {
  text = text.replace(/[\u200b\u200c\u200d\ufeff]/g, "");
  const head = /Item\s*2\.02\.?\s*Results of Operations and Financial Condition\.?\s*/i.exec(text);
  if (!head) return false;
  const para = text.slice(head.index + head[0].length, head.index + head[0].length + 500);
  const first = para.split(/(?<=\.)\s+(?=[A-Z])/)[0] ?? "";
  if (/\bpreliminary\b/i.test(first)) return true;
  // 0221: Sysco's Mar 30 deal 8-K furnished "certain information regarding … its third quarter of fiscal 2026, which ended
  // on March 28, 2026" two days after the quarter closed. No company has full results that soon (the fastest, the big
  // banks, take two weeks), so a quarter named as ended fewer than PRELIMINARY_DAYS before the filing day is a preview.
  if (!filedDay) return false;
  const filed = Date.parse(`${filedDay}T00:00:00Z`);
  // Review: only the first quarter/period/year "ended" date, so a later "week ended January 3" aside never counts.
  const m = /\b(?:quarter|period|year|fiscal \d{4})\b[^.]{0,40}?\bended(?:\s+on)?\s+([A-Z][a-z]+\s+\d{1,2},\s*\d{4})/.exec(para);
  if (!m) return false;
  const end = Date.parse(`${m[1].replace(/\s+/g, " ")} 00:00:00 UTC`);
  return Number.isFinite(end) && filed - end >= 0 && filed - end < PRELIMINARY_DAYS * 86_400_000;
}

/** 0221: a 2.02 naming a quarter that ended fewer days ago than this can only carry preliminary figures. */
export const PRELIMINARY_DAYS = 10;

/** Two 2.02 filings closer than this many days are one results release and one side filing (shared/pastDates.ts
 *  REPORT_STEP.min): a quarter apart is 84–98 days. */
export const SIDE_FILING_DAYS = 56;

/**
 * 0206: of two results 8-Ks closer than `SIDE_FILING_DAYS` (`a` newer), the one that isn't the results release, else
 * undefined (both stay, and the sheet leaves that stretch undated). One whose item 2.02 says it furnishes preliminary
 * results beside one that doesn't (`preliminaryOnly`: Nike's Jun 23 CFO 8-K, Hasbro's Apr 23 pre-announcement; the final
 * release is the report day, as Nasdaq's own table dates it); otherwise one that carries item 1.01 beside one that
 * doesn't, a deal 8-K with figures attached (GameStop, Plug Power, IonQ, Regeneron's IPR&D charge).
 */
export function sideFiling<T extends ResultsFiling>(a: T, b: T, prelimA: boolean, prelimB: boolean): T | undefined {
  if (dayNum(a.day) - dayNum(b.day) >= SIDE_FILING_DAYS) return undefined;
  // Review: a preliminary filing is the side one first (a 1.01 results release beside a preliminary 2.02 stays).
  if (prelimA !== prelimB) return prelimA ? a : b;
  if (!!a.agreement !== !!b.agreement) return a.agreement ? a : b;
  return undefined;
}

/** True when the 8-K was accepted at or after 4:00 p.m. ET: only then is the release's call time worth reading. */
export const eveningFiling = (f: ResultsFiling): boolean => f.min >= 16 * 60;

/**
 * 0210: accepted at or after 5:30 p.m. ET and dated by EDGAR on a later day. EDGAR holds such a filing until the next
 * business morning, and some companies (PepsiCo, Danaher, Centene) upload the 8-K then for a 6–8 a.m. release.
 */
export const LATE_FILING_MIN = LATE_ACCEPT_MIN;
export const lateFiling = (f: ResultsFiling): boolean => f.min >= LATE_FILING_MIN && !!f.filed && f.filed > f.day;

const ZONES: [RegExp, "ET" | "CT" | "MT" | "PT"][] = [[/^(e|eastern)/i, "ET"], [/^(c|central)/i, "CT"], [/^(m|mountain)/i, "MT"], [/^(p|pacific)/i, "PT"]];

/** A press release's HTML as plain text (tags out, common entities decoded, spaces collapsed). */
export function plainText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&ndash;|&mdash;/gi, "-")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCharCode(Number(d)))
    .replace(/&[a-z]+;/gi, " ")
    .replace(/[\u00a0\u2009\u202f]/g, " ")
    .replace(/\s+/g, " ");
}

const TIME = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)\s*\(?\s*(Eastern|Central|Mountain|Pacific|E[SD]?T|C[SD]?T|M[SD]?T|P[SD]?T)\b/gi;
const CALL_WORDS = /(conference call|earnings call|investor call|webcast|call to discuss|will host a call|host a call|call and webcast|call will)/i;

/**
 * The results call's time as the file writes it ("5:00 p.m. ET"), read from the release text: the first clock time
 * with a zone that follows a mention of the call or webcast within 300 characters. Undefined when the release names
 * none (the evening 8-K then settles nothing, as the rule says).
 */
export function releaseCallTime(text: string, day?: string): string | undefined {
  return releaseCall(text, day)?.call;
}

/** `releaseCallTime`, with where in `text` the time stands (0210: the quoted evidence is that sentence). */
export function releaseCall(text: string, day?: string): { call: string; at: number } | undefined {
  for (const m of text.matchAll(TIME)) {
    const at = m.index ?? 0;
    const before = text.slice(Math.max(0, at - 300), at);
    if (!CALL_WORDS.test(before) || /\b(replay|until|through)\s*$/i.test(text.slice(Math.max(0, at - 30), at))) continue;
    // Review: the rule needs a call on the filing's own day. Lucid's Oct 5 deliveries 8-K names a Nov 9, 2:30 p.m. PT
    // call: a release whose nearby text dates the call on another day, or doesn't date it at all, settles nothing.
    // The call's own sentence, else (when it dates nothing: Lucid's "Time: 2:30 pm PT") the one before it.
    if (day) {
      const own = callSentence(text, at);
      const dated = MONTH_DATE_ONE.test(own) || TODAY_WORDS.test(own);
      const prevAt = sentenceStart(text, at) - 1;
      if (!sameDayCall(dated || prevAt <= 0 ? own : callSentence(text, prevAt) + own, day)) continue;
    }
    const zone = ZONES.find(([re]) => re.test(m[4]))?.[1];
    if (!zone) continue;
    const ap = /^a/i.test(m[3]) ? "a.m." : "p.m.";
    const call = `${Number(m[1])}${m[2] ? `:${m[2]}` : ""} ${ap} ${zone}`;
    if (CALL.test(call)) return { call, at };
  }
  return undefined;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const TODAY_WORDS = /\b(today|this afternoon|this evening)\b/i;
const MONTH_DATE_ONE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/i;
const MONTH_DATE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi;

/** Where the sentence holding position `at` starts (a dividend's record date in the sentence before isn't the call's). */
// "a.m." / "p.m." / "Inc." aren't sentence ends: masked (same length) before splitting.
const mask = (t: string) => t.replace(/\b([ap])\.\s?m\./gi, (m) => m.replace(/\./g, "_")).replace(/\b(Inc|Corp|Co|Ltd|No|St|U\.S)\./g, (m) => m.replace(/\./g, "_"));

function sentenceStart(text: string, at: number): number {
  const start = Math.max(0, at - 300), before = mask(text.slice(start, at));
  const b = before.search(/\.\s+[A-Z][^.]*$/);
  return b >= 0 ? start + b + 1 : start;
}

/** The sentence around position `at`. */
export function callSentence(text: string, at: number): string {
  const after = text.slice(at, Math.min(text.length, at + 200));
  const a = mask(after).search(/\.\s+[A-Z]/);
  return text.slice(sentenceStart(text, at), at) + (a >= 0 ? after.slice(0, a) : after);
}

/** True when `around` dates the call on `day` ("November 2", "Nov. 2", "today", "this afternoon") and on no other day. */
export function sameDayCall(around: string, day: string): boolean {
  const month = MONTHS[Number(day.slice(5, 7)) - 1], date = Number(day.slice(8, 10));
  let same = /\b(today|this afternoon|this evening)\b/i.test(around);
  for (const m of around.matchAll(MONTH_DATE)) {
    // 0210: "the third quarter ended September 30, 2026" in the call's sentence (Centene) dates the quarter, not the call.
    if (/\b(ended|ending)\s+$/i.test(around.slice(Math.max(0, (m.index ?? 0) - 10), m.index))) continue;
    if (!month.startsWith(m[1].toLowerCase().slice(0, 3))) return false;
    if (Number(m[2]) !== date) return false;
    same = true;
  }
  return same;
}

const MONTH_YEAR = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+(\d{1,2}),?\s+(20\d\d)\b/gi;

/**
 * 0210: the release's own date, its dateline ("PURCHASE, N.Y. - October 8, 2026 - PepsiCo, Inc. (NASDAQ: PEP) today
 * reported"): the last full date within 250 characters before the release's first "today", else a letterhead date at the
 * top. Undefined when there is none.
 * PepsiCo, Danaher and Centene date the release the morning after the 8-K was accepted; Packaging Corp and Alliant
 * date it the evening they file (a release after the close, with a next-morning call).
 */
export function releaseDateline(text: string): string | undefined {
  for (const t of text.matchAll(/\btoday\b/gi)) {
    const at = t.index ?? 0;
    const dates = [...text.slice(Math.max(0, at - 250), at).matchAll(MONTH_YEAR)];
    const m = dates[dates.length - 1];
    if (m && !callDate(text, at - 250 + (m.index ?? 0) + m[0].length, at)) return isoOf(m);
    break;
  }
  // A letterhead dateline above the headline (Duke "November 5, 2026 Duke Energy reports…", Xcel, PG&E): the first full
  // date, near the top and before any "today" (Ares' first date is the quarter's end, after its "today").
  const first = [...text.matchAll(MONTH_YEAR)][0], today = text.search(/\btoday\b/i);
  if (!first || (first.index ?? 0) >= LETTERHEAD_CHARS || (today >= 0 && (first.index ?? 0) >= today)) return undefined;
  return callDate(text, (first.index ?? 0) + first[0].length) ? undefined : isoOf(first);
}
/**
 * Review: a date followed closely by a call word or a clock time is the call's date, never the release's ("XYZ REPORTS
 * Q3 RESULTS; CONFERENCE CALL OCTOBER 22, 2026 AT 9:00 A.M. ET"): an evening release would read as the next morning's.
 * Also a date preceded by a call word ("to Host Conference Call on October 22, 2026").
 */
function callDate(text: string, end: number, todayAt?: number): boolean {
  const after = text.slice(Math.max(0, end), Math.min(text.length, todayAt ?? end + 60, end + 60));
  const before = text.slice(Math.max(0, end - 80), end);
  return CALL_WORDS.test(before) || CALL_WORDS.test(after) || /\b(1[0-2]|0?[1-9])(:[0-5]\d)?\s*[ap]\.?\s?m\b/i.test(after);
}
const LETTERHEAD_CHARS = 400;
const isoOf = (m: RegExpMatchArray) => {
  const mo = MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase().slice(0, 3))) + 1;
  return `${m[3]}-${String(mo).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`;
};

/**
 * 0239: a newswire dateline, "CITY, State – Month D, YYYY –" (Teradyne: "NORTH READING, Mass. – October 27, 2026 –
 * Teradyne, Inc. (NASDAQ: TER) reported…"; Worthington Steel: "COLUMBUS, Ohio, June 24, 2026 – …"): an all-caps city,
 * an optional state, the date, then a dash, slash or parenthesis. Only near the top (the release's opening).
 */
// Review: case-sensitive (an all-caps city), so "THREE MONTHS ENDED, September 30, 2026" can't pose as a dateline.
const MONTH_WORD = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec"].flatMap((m) => [m, m.toUpperCase()]).sort((a, b) => b.length - a.length).join("|");
const CITY_DATELINE = new RegExp(`\\b(?!(?:THREE|SIX|NINE|TWELVE|MONTHS?|QUARTER|YEAR|PERIODS?|ENDED|ENDING|PAYABLE|ON|AS OF)\\b)[A-Z][A-Z.'’-]+(?:\\s+[A-Z][A-Z.'’-]+)*,\\s*(?:[A-Z][A-Za-z.]*(?:\\s+[A-Z][A-Za-z.]*)?\\s*[,–—-]+\\s*)?((?:${MONTH_WORD})\\.?\\s+(\\d{1,2}),?\\s+(20\\d\\d))\\s*(?:[–—/(]|-)`);
const CITY_DATELINE_CHARS = 2500;
/** 0239: a release letterhead, "FOR IMMEDIATE RELEASE July 27, 2026" (UHS), near the very top. */
const RELEASE_LETTERHEAD = /\bfor\s+(?:immediate\s+)?release:?\s*[–—-]?\s*((?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+\d{1,2},?\s+20\d\d)\b/i;
const RELEASE_LETTERHEAD_CHARS = 600;

/** 0239: the release's own day: a "FOR IMMEDIATE RELEASE" letterhead date, else its city dateline near the top, else `releaseDateline`. Undefined when neither reads. */
export function releaseDay(text: string): string | undefined {
  const head = RELEASE_LETTERHEAD.exec(text.slice(0, RELEASE_LETTERHEAD_CHARS));
  const hd = head ? [...head[1].matchAll(MONTH_YEAR)][0] : undefined;
  if (hd) return isoOf(hd);
  const top = text.slice(0, CITY_DATELINE_CHARS);
  const m = CITY_DATELINE.exec(top);
  if (m && /^[A-Z]{2}/.test(m[0]) && !/\b(?:ENDED|ENDING|ON|OF|AS|AT|PAYABLE|THROUGH|DATED)$/.test(m[0].split(",")[0].trim()) && !callDate(top, (m.index ?? 0) + m[0].length - 1)) {
    const d = [...m[1].matchAll(MONTH_YEAR)][0];
    if (d) return isoOf(d);
  }
  // Review: the fallback's date must not be a period's end ("THREE MONTHS ENDED, September 30, 2026") or an earlier
  // announcement ("As announced on October 20, 2026").
  const d = releaseDateline(text);
  if (!d) return undefined;
  for (const m of text.matchAll(MONTH_YEAR)) {
    if (isoOf(m) !== d) continue;
    if (/\b(?:ended|ending|through|announced|as of|payable|record|paid)\b(?:[\s,]+on)?[\s,]*$/i.test(text.slice(Math.max(0, (m.index ?? 0) - 30), m.index))) return undefined;
    break;
  }
  return d;
}

/** 0239: a dateline this far from the 8-K's `reportDate` isn't the release's day (a quarter-end, an unrelated event). */
export const DATELINE_REPORT_SLACK = 3;
/** 0239: the 8-K comes at most this many days after its evening release (Berkshire's Saturday release, Monday's 8-K). */
export const EVENING_RELEASE_MAX_DAYS = 4;
/** 0241: a weekend release (its dateline the 8-K's reportDate) may be filed up to this many days later (BRK.B May 2026: 5). */
export const WEEKEND_RELEASE_MAX_DAYS = 7;
const weekendDay = (d: string) => { const w = new Date(d + "T12:00:00Z").getUTCDay(); return w === 0 || w === 6; };

/**
 * 0239: Teradyne, UHS, NXP, Baker Hughes and Worthington Steel put out results in the evening and file the 8-K the next
 * morning (06:00–08:30 ET), so the acceptance alone reads "before the open" a day late. When the release's own day
 * (`releaseDay`) is before the acceptance day (by at most EVENING_RELEASE_MAX_DAYS) and within DATELINE_REPORT_SLACK days
 * of the 8-K's `reportDate`, that day is the report day: returned. Its session is not settled by anything here.
 * Otherwise (no reportDate, no dateline, a quarter-end as the first date, a dateline on the acceptance day): undefined.
 */
export function eveningRelease(f: ResultsFiling, text: string): string | undefined {
  if (!f.reportDate || f.reportDate >= f.day) return undefined;
  const d = releaseDay(text);
  if (!d || d >= f.day) return undefined;
  // 0241: a release dated on a Saturday or Sunday whose dateline is exactly the 8-K's reportDate is that day even when
  // the 8-K comes up to a week later (Berkshire's May 2, 2026 release, filed May 7 with its annual-meeting items).
  if (d === f.reportDate && weekendDay(d) && dayNum(f.day) - dayNum(d) <= WEEKEND_RELEASE_MAX_DAYS) return d;
  if (dayNum(f.day) - dayNum(d) > EVENING_RELEASE_MAX_DAYS) return undefined;
  return Math.abs(dayNum(d) - dayNum(f.reportDate)) <= DATELINE_REPORT_SLACK ? d : undefined;
}

/** 0210: what an evening-before release settles: the release's dateline and its morning call or webcast on that day. */
export interface MorningRelease {
  /** The release's dateline, which is EDGAR's filing date (the report day). */
  dateline: string;
  /** The morning call, remarks or webcast time on that day ("8:00 a.m. ET"), before 9:30 a.m. ET. */
  call: string;
  /** The release's sentence that names it (evidence). */
  quote: string;
}

/**
 * 0210: a late filing (`lateFiling`) whose release is dated the filing date and names a call or webcast before 9:30 a.m.
 * ET that day was a before-the-open report on the filing date (PepsiCo: accepted 5:57 p.m. Oct 7, "At approximately 6:00
 * a.m. (Eastern time) on October 8, 2026, the Company will post prepared management remarks"). A release dated the
 * acceptance day is an evening release (Packaging Corp's 9:00 a.m. call is the next morning's): undefined.
 */
export function morningRelease(f: ResultsFiling, text: string): MorningRelease | undefined {
  if (!lateFiling(f) || releaseDateline(text) !== f.filed) return undefined;
  const found = releaseCall(text, f.filed);
  if (!found || callSession(found.call) !== "bmo") return undefined;
  const quote = callSentence(text, found.at).trim().replace(/\s+/g, " ");
  return { dateline: f.filed!, call: found.call, quote: quote.length > 240 ? `…${quote.slice(-239)}` : quote };
}

const onlyOne = (xs: string[]): string | undefined => (xs.length === 1 ? xs[0] : undefined);

/** The exhibit 99 press release among a filing's documents (EDGAR's index.json `directory.item[].name`). */
export function releaseDocument(names: string[], primary: string): string | undefined {
  const htm = names.filter((n) => /\.html?$/i.test(n) && n !== primary && !/^R\d+\.htm$/i.test(n) && !/index/i.test(n));
  // 0210: Duke, Xcel, PG&E, Hormel and Leidos name the exhibit after what it is ("er-20260930xearningsreleas.htm",
  // "pge-q32026pressrelease.htm"), never "ex99".
  return htm.find((n) => /ex[-_]?99[-_.]?0?1(?!\d)|ex991|dex991|exhibit991/i.test(n)) ?? htm.find((n) => /ex[-_]?99(?![-_.]?0?[2-9])/i.test(n))
    ?? onlyOne(htm.filter((n) => /(earnings|press)[-_]?releas/i.test(n) && !/ex[-_]?99[-_.]?0?[2-9]|presentation|supplement|dividend/i.test(n)));
}

/** The archive folder (filing index) URL for an accession number. */
export const filingUrl = (cik: number, filing: string): string => `https://www.sec.gov/Archives/edgar/data/${cik}/${filing.replace(/-/g, "")}/`;

/**
 * One filing as a settled-sessions entry, when the 0127 rule settles it: accepted before 9:30 a.m. ET on its day
 * (`bmo`), or at/after 4:00 p.m. ET with a same-day release call at/after 4:00 p.m. ET (`amc`). Otherwise undefined.
 */
export function settledEntry(cik: number, f: ResultsFiling, call?: string, morning?: MorningRelease): SettledSession | undefined {
  const hm0 = `${String(Math.floor(f.min / 60)).padStart(2, "0")}:${String(f.min % 60).padStart(2, "0")}`;
  // 0210: the evening-before route, re-checked by `validateSettled` (entrySession) like every other entry.
  if (morning) {
    const e: SettledSession = {
      date: morning.dateline, hour: "bmo", filing: f.filing, accepted: f.accepted, source: filingUrl(cik, f.filing), call: morning.call, dateline: morning.dateline,
      note: `settle:habits (0210): item 2.02 8-K accepted ${hm0} ET on ${f.day}, EDGAR filing date ${morning.dateline}; release dated ${morning.dateline}: "${morning.quote}"`,
    };
    return entrySession(e) === "bmo" ? e : undefined;
  }
  const hour = filingSession(f.day, f.accepted, call);
  if (!hour) return undefined;
  const hm = `${String(Math.floor(f.min / 60)).padStart(2, "0")}:${String(f.min % 60).padStart(2, "0")}`;
  return {
    date: f.day, hour, filing: f.filing, accepted: f.accepted, source: filingUrl(cik, f.filing),
    ...(hour === "amc" && call ? { call } : {}),
    note: `settle:habits (0205): item 2.02 8-K accepted ${hm} ET${hour === "amc" ? `, release call ${call}` : ""}`,
  };
}

/**
 * 0205: the side 3 or more of the last four results 8-Ks fall on (the critic's sweep rule), and only when the newest
 * one is on it: a newest filing on the other side or settling nothing means the habit may have moved (Zscaler's Nov 23
 * report came out before the open after three evening ones; Concentrix, 0183), so nothing is settled.
 */
export function filingsHabit(entries: (SettledSession | undefined)[]): "bmo" | "amc" | undefined {
  const hours = entries.slice(0, HABIT_FILINGS).map((e) => e?.hour);
  const h = hours[0];
  return h && hours.filter((x) => x === h).length >= 3 ? h : undefined;
}

/** One entry on one line, as the hand-curated ones are written (`{ "date": "…", "hour": "bmo", … }`). */
const entryLine = (e: object): string => `{ ${Object.entries(e).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;

/**
 * The settled-sessions file as text: keys in their existing order (new symbols appended), each symbol's entries in
 * their existing order with new ones appended, one entry per line. Re-running the script leaves curated lines as they were.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatSettled(file: Record<string, any>): string {
  const blocks = Object.entries(file).map(([k, v]) =>
    Array.isArray(v) ? `  ${JSON.stringify(k)}: [\n${v.map((e) => `    ${entryLine(e)}`).join(",\n")}\n  ]` : `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n${blocks.join(",\n")}\n}\n`;
}
