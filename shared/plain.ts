// Plain-English helpers for the Everyday lens: what a company does, when it reports, how the market feels.
// Pure and deterministic (unit-tested) — no AI spend, no network.
import type { EarningsEvent, Session } from "./types";
import { unconfirmedRow } from "./closedRows";
import { fmtDay } from "./clock";

const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

/** Finnhub / GICS industry → what the company actually does, in words a non-investor uses.
 *  Order matters: specific patterns first. 0160: "Biotechnology" and "Health Care Technology" contain "technology",
 *  so health is tested before the software line, and that line is anchored to Finnhub's bare "Technology". */
const INDUSTRY: [RegExp, string][] = [
  [/semiconductor/i, "designs or makes computer chips"],
  [/pharma|biotech|health|life sciences|medical/i, "works on medicines, healthcare or medical devices"],
  [/^technology$|software|information technology|it services/i, "sells software and tech services"],
  [/internet|interactive media|media/i, "runs websites, apps or media people use every day"],
  [/retail|consumer discretionary/i, "sells things people buy for themselves"],
  [/consumer staples|food|beverage|household|consumer products|personal (care )?products/i, "makes everyday things people buy every week"],
  [/bank|financial|capital markets|insurance/i, "handles money — banking, investing or insurance"],
  [/oil|gas|energy/i, "produces or moves oil, gas or other energy"],
  [/utilit/i, "supplies electricity, gas or water"],
  [/real estate|reit/i, "owns and rents out buildings"],
  [/airline/i, "flies passengers"],
  [/automobile|auto/i, "makes cars or car parts"],
  [/aerospace|defense/i, "builds planes, rockets or defense equipment"],
  [/telecom|communication/i, "runs phone, internet or TV networks"],
  [/distributor|trading compan/i, "supplies other businesses with parts, tools and equipment"],
  [/^building/i, "makes heating, cooling, locks and other building parts"],
  [/packaging|containers/i, "makes boxes, cans, labels and other packaging"],
  [/professional services/i, "helps businesses with payroll, data or engineering"],
  [/commercial services/i, "handles trash pickup, uniforms and pest control for businesses"],
  [/tobacco/i, "makes cigarettes and other tobacco and nicotine products"],
  [/textiles|apparel|luxury/i, "makes clothes, shoes or accessories"],
  [/leisure products/i, "makes toys, games or fitness gear"],
  [/consumer services/i, "sells services people sign up for themselves, like classes or learning apps"],
  [/machinery|industrial|electrical equipment|construction|logistics|road|rail|marine/i, "builds or moves the physical stuff the economy runs on"],
  [/hotel|restaurant|leisure/i, "runs hotels, restaurants or entertainment"],
  [/chemical|metal|mining|materials/i, "produces raw materials like metals and chemicals"],
];

const HOMES = "builds and sells new homes";
const MINES = "mines bitcoin in large data centers";
const MINES_AI = "runs data centers that mine bitcoin or power AI";

/** 0160: companies whose listed industry misdescribes them. Keep this short; each line follows the company's own description. */
const BY_SYMBOL: Record<string, string> = {
  THO: "makes RVs and camper trailers",
  DHI: HOMES, LEN: HOMES, NVR: HOMES, PHM: HOMES,
  SONY: "makes electronics, video games, music and movies",
  GRMN: "makes GPS devices, smartwatches and other gadgets",
  BR: "runs the back office for banks and brokers",
  CPRT: "runs online auctions for used and damaged cars",
  VLTO: "makes water-testing and product-labeling equipment",
  // 0192/0208: homebuilders outside the universe come back from Finnhub as "Consumer products".
  KBH: HOMES, TOL: HOMES, MTH: HOMES, TMHC: HOMES, TPH: HOMES, MHO: HOMES, CCS: HOMES, LGIH: HOMES, BZH: HOMES,
  DFH: HOMES, GRBK: HOMES, HOV: HOMES,
  // 0208: hardware makers in Finnhub's bare "Technology" bucket.
  AAPL: "makes iPhones, Macs and other devices, plus the services on them",
  DELL: "makes computers, servers and data storage",
  HPQ: "makes computers and printers",
  HPE: "makes servers, storage and networking gear",
  SMCI: "makes servers for data centers and AI",
  NTAP: "makes data storage systems for businesses",
  P: "makes data storage systems for businesses",
  STX: "makes hard drives for computers and data centers",
  WDC: "makes hard drives for computers and data centers",
  SNDK: "makes flash memory and storage drives",
  // 0208: bitcoin miners and crypto holders, also in "Technology".
  MARA: MINES, RIOT: MINES, CLSK: MINES, BTDR: MINES,
  CORZ: MINES_AI, HUT: MINES_AI, CIFR: MINES_AI, WULF: MINES_AI, IREN: MINES_AI, BITF: MINES_AI,
  MSTR: "holds bitcoin and sells business software",
  BMNR: "holds the cryptocurrency ether as its main asset",
  CRCL: "issues USDC, a digital coin pegged to the dollar",
  // 0208: "Communications" equipment makers don't run networks.
  CSCO: "makes networking equipment and security software",
  ANET: "makes networking equipment for data centers",
  CIEN: "makes fiber-optic networking equipment",
  LITE: "makes lasers and optical parts for networks",
  MSI: "makes radios and safety tech for police and first responders",
  // 0208: apps and theaters filed under hotels, media and road & rail.
  AMC: "runs movie theaters",
  ABNB: "runs an app for booking homes and stays from hosts",
  DASH: "runs an app that delivers food and groceries",
  BKNG: "runs websites and apps for booking hotels and trips",
  EXPE: "runs websites and apps for booking hotels and trips",
  UBER: "runs apps for rides and food delivery",
  LYFT: "runs an app for booking rides",
  GRAB: "runs an app for rides, food delivery and payments",
  // 0213: health insurers in the Health Care bucket don't make medicines; cruise lines and cable aren't hotels or apps.
  UNH: "sells health insurance and runs clinics and pharmacy services",
  ELV: "sells health insurance, including Anthem Blue Cross plans",
  CNC: "runs government health plans like Medicaid and Medicare",
  HUM: "sells health insurance, mostly Medicare plans",
  CI: "sells health insurance and runs Express Scripts, which manages drug benefits",
  CVS: "runs CVS drugstores, Aetna health insurance and Caremark drug benefits",
  CCL: "runs Carnival, Princess and other cruise lines",
  RCL: "runs Royal Caribbean, Celebrity and Silversea cruises",
  NCLH: "runs Norwegian, Oceania and Regent cruises",
  CHTR: "runs the Spectrum cable TV, internet and phone network",
};

/** "Apple Inc." → "Apple". One legal suffix only ("UnitedHealth Group Incorporated" → "UnitedHealth Group").
 *  0208: also "Incorporated", "Limited", "Company" ("& Co.", "& Company", "and Company", "& Company, Incorporated", "Public Limited
 *  Company"), and the "The" that comes with "Company" or "Group" ("The Clorox Company" → "Clorox"). */
const SUFFIX = /(?:,?\s+(?:and|&)\s+(?:Company|Co\.?)(?:,?\s+Incorporated)?|\s+Public Limited Company|,?\s+(?:Inc\.?|Incorporated|Corporation|Corp\.?|Co\.?|Company|Ltd\.?|Limited|plc|Holdings?|Group))$/i;
export function shortName(name: string): string {
  const m = name.match(SUFFIX);
  if (!m) return name;
  let n = name.slice(0, m.index).trim();
  // 0213: "The Cigna Group" → "Cigna", not "The Cigna".
  if (/company|group/i.test(m[0])) n = n.replace(/^The\s+/, "");
  return n || name;
}

export function whatTheyDo(name: string, industry?: string | null, symbol?: string | null): string {
  const n = shortName(name);
  const own = symbol ? BY_SYMBOL[symbol.toUpperCase()] : undefined;
  if (own) return `${n} ${own}.`;
  const hit = industry ? INDUSTRY.find(([re]) => re.test(industry)) : undefined;
  return hit ? `${n} ${hit[1]}.` : industry ? `${n} is a ${industry.toLowerCase()} company.` : `${n} is a publicly traded company.`;
}

const SESSION_WORDS: Record<Session, string> = { bmo: "before the market opens", amc: "after the market closes", dmh: "during market hours", "": "(time not confirmed yet)" };

/** The day alone: "today", "tomorrow", "Thursday", "on Nov 17". */
export function dayPlain(date: string, today: string): string {
  const n = daysBetween(today, date);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n > 1 && n < 7 ? fmtDay(date, { weekday: "long" }) : `on ${fmtDay(date, { month: "short", day: true })}`;
}

/** "tomorrow after the market closes", "Thursday before the market opens", "on Nov 17 …". */
export function whenPlain(date: string, session: Session, today: string): string {
  return `${dayPlain(date, today)} ${SESSION_WORDS[session]}`;
}

/** 0249: how many reports the calendar has for the rest of this week (today through Friday; on a weekend, the week
 *  ahead), and the next report day after it. `count: null` means the calendar couldn't say (a day in the week didn't
 *  load), so nothing may claim the week is empty or busy. */
export interface WeekReports { today: string; count: number | null; next: string | null }

const addDays = (d: string, n: number) => { const x = parse(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addDay = (d: string) => addDays(d, 1);

/** The Friday that closes "this week" for `today` (a Saturday or Sunday looks at the week ahead). */
export function weekEndOf(today: string): string {
  const wd = parse(today).getUTCDay();
  const add = wd === 6 ? 6 : wd === 0 ? 5 : 5 - wd;
  return addDays(today, add);
}

/** Count the calendar's reports for the rest of the week. `unsure` lists days the calendar couldn't load (warnings,
 *  still loading): an empty week with one of those in it is unknown, never "no reports", and one after Friday but
 *  before the next report day means that day isn't named. */
type WeekRow = Partial<Pick<EarningsEvent, "c" | "od" | "o" | "x" | "xd" | "xf" | "eA" | "rA">> & { d: string };
export function weekReports(events: readonly WeekRow[], today: string, unsure: readonly string[] = []): WeekReports {
  const end = weekEndOf(today);
  // A weekend's "week ahead" is Monday to Friday.
  const start = [0, 6].includes(parse(today).getUTCDay()) ? addDays(end, -4) : today;
  // Self-review: a row projected onto a holiday, a projection that passed unreported or a contested day that came
  // isn't a dated report (0064/0072/0078); Today doesn't draw them as reports either.
  const dated = events.filter((e) => !unconfirmedRow(e, today));
  const count = dated.filter((e) => e.d >= start && e.d <= end).length;
  let next: string | null = dated.map((e) => e.d).filter((d) => d > end).sort()[0] ?? null;
  // A day between Friday and that one that didn't load may hold reports: name no day rather than the wrong one.
  if (next && unsure.some((d) => d > end && d < next!)) next = null;
  const blind = unsure.some((d) => d >= start && d <= end);
  return { today, count: count === 0 && blind ? null : count, next };
}

/** 0249: the week's reports from a calendar answer. A day it couldn't load, is still loading or read cold counts as
 *  unsure; a warning that names no day blinds the whole range. No answer at all is unknown. */
export function weekFromCalendar(cal: { from: string; to: string; events: readonly WeekRow[]; warnings?: readonly string[]; loadingDays?: readonly string[]; warming?: readonly string[]; pending?: number } | null | undefined, today: string): WeekReports | null {
  if (!cal) return null;
  // Overseas names still being fetched (0024) may land in the week: an empty week isn't known yet.
  if (cal.pending) { const w = weekReports(cal.events, today, []); return w.count ? w : { ...w, count: null, next: null }; }
  const unsure = [...(cal.loadingDays ?? []), ...(cal.warming ?? [])];
  for (const w of cal.warnings ?? []) {
    const days = w.match(/\d{4}-\d{2}-\d{2}/g);
    if (days) unsure.push(...days);
    else for (let d = cal.from; d <= cal.to; d = addDay(d)) unsure.push(d);
  }
  // Days of the week outside the answer's range aren't known to be empty.
  for (let d = today; d < cal.from && d <= weekEndOf(today); d = addDay(d)) unsure.push(d);
  for (let d = addDay(cal.to); d <= weekEndOf(today); d = addDay(d)) unsure.push(d);
  return weekReports(cal.events, today, unsure);
}

/** Market Mood in one sentence a non-investor understands. 0249: the calm band's "reports this week" line only when
 *  the calendar has reports this week; an empty week says so and names the next report day. */
export function moodPlain(score: number, week?: WeekReports | null): { headline: string; line: string } {
  if (score < 25) return { headline: "Investors are scared", line: "Lots of selling and hiding in safe places. Prices can swing hard on any news." };
  if (score < 45) return { headline: "Investors are nervous", line: "People are being careful right now — bad news tends to hit harder than good news helps." };
  if (score <= 55) return { headline: "Investors are calm", line: `Neither scared nor greedy. ${calmTail(week)}` };
  if (score <= 75) return { headline: "Investors are optimistic", line: "Money is flowing into stocks. Expectations are high, so a miss can sting." };
  return { headline: "Investors are euphoric", line: "Everyone's buying. That's often when it pays to be the calm one." };
}

function calmTail(week?: WeekReports | null): string {
  if (!week || week.count == null) return "The next reports will set the tone.";
  if (week.count > 0) return "Reports this week will set the tone.";
  const span = [0, 6].includes(parse(week.today).getUTCDay()) ? "in the week ahead" : "this week";
  return week.next ? `No reports ${span}; the next ones are on ${fmtDay(week.next, { weekday: "short", month: "short", day: true })}.` : `No reports ${span}.`;
}

/** Typical earnings move in words: ±2% is "a small wobble", ±10% is "a big jump either way". */
export function movePlain(move: number | null): string {
  if (move == null) return "We don't have enough past reports to say how much it usually moves.";
  const m = move.toFixed(1);
  if (move < 3) return `Usually moves about ±${m}% on a report — a small wobble.`;
  if (move < 6) return `Usually moves about ±${m}% on a report — a noticeable swing.`;
  if (move < 10) return `Usually moves about ±${m}% on a report — a big swing, up or down.`;
  return `Usually moves about ±${m}% on a report — a very big jump, up or down.`;
}
