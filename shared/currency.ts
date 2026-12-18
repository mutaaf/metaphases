// Reporting currency for estimates. Finnhub's calendar estimates (EPS and revenue) for foreign
// filers come in the company's reporting currency (JPY, CNY, TWD, DKK…), while Nasdaq's history is
// USD. Never format a number with "$" unless we know it's dollars, and never compare across bases.

/** Display prefix per ISO code. Distinct prefixes where symbols collide (¥ yen vs CN¥ yuan, NT$). */
const SYMBOL: Record<string, string> = {
  USD: "$", JPY: "¥", CNY: "CN¥", TWD: "NT$", HKD: "HK$", EUR: "€", GBP: "£", DKK: "DKK ", CHF: "CHF ",
  KRW: "₩", INR: "₹", BRL: "R$", CAD: "CA$", AUD: "A$", SEK: "SEK ", NOK: "NOK ", ILS: "₪", SGD: "S$", MXN: "MX$", VND: "₫",
};
const NAME: Record<string, string> = {
  USD: "US dollars", JPY: "Japanese yen", CNY: "Chinese yuan", TWD: "Taiwan dollars", HKD: "Hong Kong dollars", EUR: "euros",
  GBP: "British pounds", DKK: "Danish kroner", CHF: "Swiss francs", KRW: "Korean won", INR: "Indian rupees", BRL: "Brazilian reais",
  CAD: "Canadian dollars", AUD: "Australian dollars", SEK: "Swedish kronor", NOK: "Norwegian kroner", ILS: "Israeli shekels",
  SGD: "Singapore dollars", MXN: "Mexican pesos", VND: "Vietnamese dong",
};
/** Home currency by ISO country, used only to name a currency once the numbers prove it isn't USD. */
const HOME: Record<string, string> = { JP: "JPY", CN: "CNY", HK: "HKD", TW: "TWD", DK: "DKK", KR: "KRW", IN: "INR", DE: "EUR", NL: "EUR", FR: "EUR", LU: "EUR", BR: "BRL" };

/** "" means "not dollars, currency unknown". */
export type Currency = string;

export const normCurrency = (c: unknown): Currency | null => {
  if (typeof c !== "string") return null;
  const u = c.trim().toUpperCase();
  if (u === "RMB") return "CNY";
  return /^[A-Z]{3}$/.test(u) ? u : null;
};

export const isUsd = (c: Currency | null | undefined) => c == null || c === "USD";
export const currencyName = (c: Currency | null | undefined) => (isUsd(c) ? "US dollars" : c ? NAME[c] ?? c : "the company's home currency");
const prefix = (c: Currency | null | undefined) => (isUsd(c) ? "$" : c ? SYMBOL[c] ?? `${c} ` : "");
const suffix = (c: Currency | null | undefined) => (c === "" ? " (local currency)" : "");

export interface CurrencyInputs {
  /** Finnhub profile2 `estimateCurrency` ("Currency used in Estimates data"). */
  estimateCurrency?: unknown;
  /** Finnhub profile2 `currency`. Not trusted on its own (it can name the reporting currency, or USD for a cap in pesos or pounds: SQM, SHEL); it only names the currency once the numbers prove a non-USD basis. */
  currency?: unknown;
  /** Seeded/refreshed `ec` from data/universe.json. */
  known?: unknown;
  /** 0140: the ticker, for filers known to take dollar estimates and report in another currency (`ACTUALS_IN`). */
  symbol?: string;
  /** ISO country of the company. */
  country?: string | null;
  /** The upcoming EPS estimate, in the unknown basis. */
  epsE?: number | null;
  /** Recent EPS figures known to be USD (Nasdaq history). */
  usdEps?: (number | null | undefined)[];
}

/**
 * The estimate's currency. Order: Finnhub's `estimateCurrency`, then the universe's refreshed value, then a
 * ratio check against USD history for non-US companies (|epsE| more than 4× the largest of the last
 * USD actuals, when those are at least 0.20, means a different basis; tiny GAAP histories like
 * ESTC's 0.06 against a 0.83 adjusted estimate are too noisy to judge). US companies with no other signal are USD.
 */
export function estimateCurrency(i: CurrencyInputs): Currency {
  const own = normCurrency(i.estimateCurrency);
  // 0140: a currency worth a thousandth of a dollar or less can't hold a dollar-sized estimate. VinFast's profile says
  // VND, but its consensus (−$0.46) is dollars per share, the same size as Nasdaq's dollar actuals.
  if (own && (dollarSizedIn(own, i.epsE, i.usdEps) || knownDollarEstimates(own, i.symbol))) return "USD";
  if (own) return own;
  const known = normCurrency(i.known);
  if (known && known !== "USD") return known;
  const country = (i.country ?? "").toUpperCase();
  if (country && country !== "US" && i.epsE != null && Number.isFinite(i.epsE)) {
    const usd = (i.usdEps ?? []).filter((x): x is number => x != null && Number.isFinite(x)).slice(0, 4).map(Math.abs);
    const max = usd.length ? Math.max(...usd) : 0;
    // Same sign as the latest USD print: a dollar filer swinging to a loss isn't a currency signal.
    const latest = (i.usdEps ?? []).find((x): x is number => x != null && Number.isFinite(x));
    const sameSign = latest == null || latest === 0 || Math.sign(latest) === Math.sign(i.epsE);
    const listed = normCurrency(i.currency);
    // Only name a currency we can support with a source; never label a filer "not dollars" on a guess.
    const named = listed && listed !== "USD" ? listed : HOME[country];
    if (named && sameSign && max >= 0.2 && Math.abs(i.epsE) > 4 * max) return named;
  }
  return "USD";
}

/**
 * 0140: filers whose consensus is in US dollars but whose feed actuals arrive in the currency they report in, from
 * their annual report (VinFast's 20-F is in Vietnamese dong). Only names the currency; `actualCurrency` finds the rows, and it's standing evidence that the estimates are dollars (`estimateCurrency`).
 */
const ACTUALS_IN: Record<string, Currency> = { VFS: "VND" };
/** 0140: currencies of a thousand or more to the dollar. An estimate in one is never dollar-sized. */
const BIG_UNIT = new Set(["VND", "KRW", "IDR"]);

/** 0140: the company names a big-unit currency, but the estimate is the size of its recent dollar actuals (within 4×). */
function dollarSizedIn(c: Currency, epsE: number | null | undefined, usdEps: (number | null | undefined)[] | undefined): boolean {
  if (!BIG_UNIT.has(c) || epsE == null || !Number.isFinite(epsE)) return false;
  const usd = (usdEps ?? []).filter((x): x is number => x != null && Number.isFinite(x)).slice(0, 4).map(Math.abs);
  const max = usd.length ? Math.max(...usd) : 0;
  return max >= 0.05 && Math.abs(epsE) <= 4 * max;
}

/** 0140 review: VinFast's profile says VND with or without an upcoming estimate or Nasdaq's history to size it against. */
const knownDollarEstimates = (c: Currency, symbol: string | undefined) => !!symbol && ACTUALS_IN[symbol] === c;

/**
 * 0140: the currency the company's own filings are in, when it isn't the estimate's (VinFast: dollar estimates, dong
 * financials). Undefined when they're the same. Used for the quarterly figures, never for the estimates.
 */
export function reportingCurrency(i: CurrencyInputs): Currency | undefined {
  const own = normCurrency(i.estimateCurrency);
  return own && (dollarSizedIn(own, i.epsE, i.usdEps) || knownDollarEstimates(own, i.symbol)) ? own : undefined;
}

/** 0140: an actual this many times its estimate is in another currency, not a result (dong per share vs dollars). */
export const ACTUAL_CURRENCY_RATIO = 1000;
/** 0140: below these an estimate is too near zero for the ratio to mean anything ($0.05 a share, $1M revenue). */
const EPS_FLOOR = 0.05, REV_FLOOR = 1e6;
/** 0140 review: a known dong reporter's per-share actual this large is dong, estimate or not (a dollar EPS is never ±100). */
const KNOWN_EPS_SIZE = 100;
const fin = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const offBy = (est: number | null | undefined, act: number | null | undefined, floor: number) =>
  fin(est) && fin(act) && Math.abs(est) >= floor && Math.abs(act) >= ACTUAL_CURRENCY_RATIO * Math.abs(est);

/**
 * 0140: the currency a dollar row's EPS actual is in when it isn't dollars: 1,000× or more its estimate, or, for a
 * filer we know reports in another currency, ±100 or more a share. The company's reporting currency when we know it,
 * else "" ("local currency"). Undefined for an ordinary row, and for any row whose estimates aren't in dollars.
 * Revenue alone never tags the row (review: a dollar-per-ADR EPS beside won revenue is still a dollar EPS); its own
 * ratio already keeps revenue unjudged (`revenueVerdict`), and `revenueActualOff` says so.
 */
export function actualCurrency(s: string, e: { eE?: number | null; eA?: number | null }, estCur: Currency | null | undefined): Currency | undefined {
  if (!isUsd(estCur)) return undefined;
  const known = ACTUALS_IN[s];
  if (offBy(e.eE, e.eA, EPS_FLOOR) || (known && fin(e.eA) && Math.abs(e.eA) >= KNOWN_EPS_SIZE)) return known ?? "";
  return undefined;
}

/** 0140: a dollar row's revenue actual 1,000× or more its estimate is in another currency. */
export const revenueActualOff = (e: { rE?: number | null; rA?: number | null }, estCur: Currency | null | undefined): boolean =>
  isUsd(estCur) && offBy(e.rE, e.rA, REV_FLOOR);

/** 0140: tag each dollar row whose actuals are in another currency (`ac`), so nothing prints them with "$" or grades them. */
export function tagActualCurrency<T extends { s: string; eE?: number | null; eA?: number | null; rE?: number | null; rA?: number | null; ec?: string; ac?: string }>(rows: T[], curOf: (s: string) => string): T[] {
  return rows.map((r) => {
    const ac = actualCurrency(r.s, r, r.ec ?? curOf(r.s));
    if (ac === undefined) { if (r.ac === undefined) return r; const { ac: _ac, ...rest } = r; return rest as T; }
    return r.ac === ac ? r : { ...r, ac };
  });
}

/** A minus sign only when the figure as printed isn't zero: -0.0017 is "$0.00", never "-$0.00" (0089). */
const minus = (v: number, body: string) => (v < 0 && /[1-9]/.test(body) ? "-" : "");

/** Per-share figure: "$2.02", "¥64.50", "-CN¥0.96", or "64.50 (local currency)". */
export function epsIn(v: number | null | undefined, c?: Currency | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const body = Math.abs(v).toFixed(2);
  return `${minus(v, body)}${prefix(c)}${body}${suffix(c)}`;
}

/** Large amount: "$13.5B", "¥13.48T", "CN¥33.7B". */
export function moneyIn(v: number | null | undefined, c?: Currency | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  const p = prefix(c);
  const body = a >= 1e12 ? `${(a / 1e12).toFixed(2)}T` : a >= 1e9 ? `${(a / 1e9).toFixed(a >= 1e11 ? 0 : 1)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(0)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(0)}K` : a.toFixed(0);
  return `${minus(v, body)}${p}${body}${suffix(c)}`;
}

/** 0136: a gap this wide between last quarter's actual and the estimate is not a like-for-like change. */
const LIKE_FOR_LIKE = 1.5;
/** 0136: within a cent and a half, two sources name the same actual. */
const SAME_ACTUAL = 0.015;

/** 0136: last quarter's actual is more than 1.5× the estimate or under 0.67×, the sign flips, or one is near zero and
 * the other isn't. Then the two quarters aren't like for like, and the gap is never set out as a bare change. */
export function notLikeForLike(epsE: number, last: number): boolean {
  if (!Number.isFinite(epsE) || !Number.isFinite(last)) return false;
  const e = Math.abs(epsE), l = Math.abs(last);
  if (e < 0.01 || l < 0.01) return Math.max(e, l) >= 0.05;
  if (Math.sign(epsE) !== Math.sign(last)) return true;
  const r = l / e;
  return r > LIKE_FOR_LIKE || r < 1 / LIKE_FOR_LIKE;
}

/** 0136: two sources name different actuals for one quarter (more than a cent and a half apart). */
export const actualsSplit = (a: number | null | undefined, b: number | null | undefined): boolean =>
  a != null && b != null && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) > SAME_ACTUAL;

/**
 * The Read's estimate bullet. Only a USD estimate is set against last quarter's USD actual; a
 * foreign-currency estimate is named in its own currency and never compared with a dollar figure.
 * `lastUsdEpsA` is last quarter's actual on the estimate's own basis (Finnhub's, 0058). `historyEpsA` is the
 * actual the sheet's report history shows for that quarter (Nasdaq's). 0136: when they differ, the bullet
 * names both, so one quarter never has two unexplained "last quarter" figures on one sheet; and a wide gap
 * is never set out as a like-for-like change. `otherEpsA` (0152 a) is Nasdaq's actual for that quarter when the history
 * row carries the feed's pair instead (0147's split), so the second figure is still named.
 */
/** 0194: the next estimate when last quarter's figure is the release's reported (GAAP) EPS, which isn't on the estimate's
 *  basis (NTRS: $3.40 with one-time gains in it, against an estimate that leaves them out): stated, never compared. */
export function readEstimateOffBasis(name: string, epsE: number | null | undefined, lastA: number | null | undefined): string | null {
  if (epsE == null || !Number.isFinite(epsE)) return null;
  const head = `Wall Street expects ${epsIn(epsE, "USD")} a share for the next report.`;
  if (lastA == null || !Number.isFinite(lastA)) return head;
  return `${head} Last quarter's ${epsIn(lastA, "USD")} is the figure ${name}'s release prints, which may not be on the same basis as that estimate (one-off items can be in one and not the other), so we don't compare the two.`;
}

export function readEstimate(name: string, epsE: number | null | undefined, c: Currency | null | undefined, lastUsdEpsA: number | null | undefined, historyEpsA?: number | null, otherEpsA?: number | null): string | null {
  if (epsE == null || !Number.isFinite(epsE)) return null;
  if (!isUsd(c)) return `Wall Street expects ${epsIn(epsE, c)} a share. That's in ${currencyName(c)}, the currency ${name} reports in, so don't compare it with the US-dollar share price.`;
  if (lastUsdEpsA == null || !Number.isFinite(lastUsdEpsA)) return null;
  const head = `Wall Street expects ${epsIn(epsE, "USD")} a share, versus ${epsIn(lastUsdEpsA, "USD")} last quarter`;
  const split = actualsSplit(lastUsdEpsA, historyEpsA);
  // 0152 (a): the history row shows the feed's pair (0147), so Nasdaq's figure for the quarter is named on its own.
  const other = !split && actualsSplit(lastUsdEpsA, otherEpsA);
  const line = split
    ? `${head} on the same basis as that estimate. Nasdaq's figure for that quarter, in the report history, is ${epsIn(historyEpsA, "USD")}: the two sources report different figures.`
    : other
      ? `${head} on the same basis as that estimate. Nasdaq's figure for that quarter is ${epsIn(otherEpsA, "USD")}: the two sources report different figures.`
      : `${head}.`;
  return notLikeForLike(epsE, lastUsdEpsA) || (split && notLikeForLike(epsE, historyEpsA!)) || (other && notLikeForLike(epsE, otherEpsA!))
    ? `${line} The two quarters aren't like for like (one-off items or a seasonal swing can move a single quarter), so don't read the gap as a trend.`
    : line;
}
