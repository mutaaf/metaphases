// 0205: the pure half of `npm run settle:habits` (scripts/settle-habits.ts). EDGAR (data.sec.gov) is never a runtime
// host: the script reads it offline and commits what it settles to data/settled-sessions.json, where `validateSettled`
// re-checks every entry against the 0127 rule. This file turns one company's submissions JSON into the reports its
// results 8-Ks (item 2.02) settle, and reads a same-day call time out of the results press release (exhibit 99.1),
// which the rule needs before an evening 8-K settles "after the close" (HP: evening 8-K, next-morning call).
import { CALL } from "./dateOverrides";
import { etClock, filingSession, type SettledSession } from "./settledSessions";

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
}

const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** EDGAR's "2026-11-02T21:30:23.000Z" as the file's "2026-11-02T21:30:23Z". */
export const normAccepted = (s: string): string => s.replace(/\.\d+Z$/, "Z");

/** 8-K items that mark a deal, spin-off or delisting filing that merely carries item 2.02 along. */
const TRANSACTION_ITEMS = new Set(["1.01", "1.02", "2.01", "3.01", "3.03"]);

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
    if (have && have.accepted <= accepted) continue;
    byDay.set(day, { filing: String(r.accessionNumber[i]), accepted, day, min, primaryDocument: String(r.primaryDocument?.[i] ?? "") });
  }
  return [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, n);
}

/** True when the 8-K was accepted at or after 4:00 p.m. ET: only then is the release's call time worth reading. */
export const eveningFiling = (f: ResultsFiling): boolean => f.min >= 16 * 60;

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
    if (CALL.test(call)) return call;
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
    if (!month.startsWith(m[1].toLowerCase().slice(0, 3))) return false;
    if (Number(m[2]) !== date) return false;
    same = true;
  }
  return same;
}

/** The exhibit 99 press release among a filing's documents (EDGAR's index.json `directory.item[].name`). */
export function releaseDocument(names: string[], primary: string): string | undefined {
  const htm = names.filter((n) => /\.html?$/i.test(n) && n !== primary && !/^R\d+\.htm$/i.test(n) && !/index/i.test(n));
  return htm.find((n) => /ex[-_]?99[-_.]?0?1(?!\d)|ex991|dex991|exhibit991/i.test(n)) ?? htm.find((n) => /ex[-_]?99(?![-_.]?0?[2-9])/i.test(n));
}

/** The archive folder (filing index) URL for an accession number. */
export const filingUrl = (cik: number, filing: string): string => `https://www.sec.gov/Archives/edgar/data/${cik}/${filing.replace(/-/g, "")}/`;

/**
 * One filing as a settled-sessions entry, when the 0127 rule settles it: accepted before 9:30 a.m. ET on its day
 * (`bmo`), or at/after 4:00 p.m. ET with a same-day release call at/after 4:00 p.m. ET (`amc`). Otherwise undefined.
 */
export function settledEntry(cik: number, f: ResultsFiling, call?: string): SettledSession | undefined {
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
