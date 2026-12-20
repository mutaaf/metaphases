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

/**
 * The newest `HABIT_FILINGS` results 8-Ks (form 8-K, item 2.02; never an 8-K/A, which re-files an old release) accepted
 * within `HABIT_LOOKBACK_DAYS` of `today`, newest first. A second results 8-K on the same New York day is the same report.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resultsFilings(submissions: any, today: string): ResultsFiling[] {
  const r = submissions?.filings?.recent;
  if (!r || !Array.isArray(r.form)) return [];
  const out: ResultsFiling[] = [];
  const days = new Set<string>();
  const idx = r.form.map((_: unknown, i: number) => i).sort((a: number, b: number) => String(r.acceptanceDateTime[b]).localeCompare(String(r.acceptanceDateTime[a])));
  for (const i of idx) {
    if (r.form[i] !== "8-K") continue;
    const items = String(r.items?.[i] ?? "").split(",").map((x: string) => x.trim());
    if (!items.includes("2.02")) continue;
    const accepted = normAccepted(String(r.acceptanceDateTime[i] ?? ""));
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(accepted)) continue;
    const { day, min } = etClock(accepted);
    if (day > today || dayNum(today) - dayNum(day) > HABIT_LOOKBACK_DAYS || days.has(day)) continue;
    days.add(day);
    out.push({ filing: String(r.accessionNumber[i]), accepted, day, min, primaryDocument: String(r.primaryDocument?.[i] ?? "") });
    if (out.length >= HABIT_FILINGS) break;
  }
  return out;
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
export function releaseCallTime(text: string): string | undefined {
  for (const m of text.matchAll(TIME)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 300), m.index);
    if (!CALL_WORDS.test(before)) continue;
    const zone = ZONES.find(([re]) => re.test(m[4]))?.[1];
    if (!zone) continue;
    const ap = /^a/i.test(m[3]) ? "a.m." : "p.m.";
    const call = `${Number(m[1])}${m[2] ? `:${m[2]}` : ""} ${ap} ${zone}`;
    if (CALL.test(call)) return call;
  }
  return undefined;
}

/** The exhibit 99 press release among a filing's documents (EDGAR's index.json `directory.item[].name`). */
export function releaseDocument(names: string[], primary: string): string | undefined {
  const htm = names.filter((n) => /\.html?$/i.test(n) && n !== primary && !/^R\d+\.htm$/i.test(n) && !/index/i.test(n));
  return htm.find((n) => /ex[-_]?99[-_.]?0?1|ex991|dex991|exhibit991|ex99/i.test(n)) ?? htm.find((n) => /99/.test(n));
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
