// 0019 · "Explain like I'm new": one tap on a number in the Everyday lens says what *that* number means
// for *that* company, in a sentence or two. Pure and deterministic (unit-tested): no AI, no network.
// Callers pass figures already formatted (epsIn/moneyIn), so currency stays the caller's job.
// Explained, never advice: nothing here says buy, sell, hold, a price target or a confidence.
import type { Grade } from "./types";

export type ExplainField = "eps" | "revenue" | "move" | "quality";

export interface ExplainCtx {
  /** Short company name ("Apple"). */
  name: string;
  /** Formatted EPS estimate ("$2.53"), or null when we have none. */
  eps?: string | null;
  /** A REIT whose results come in as FFO: the feed's EPS estimate isn't the bar, so it isn't quoted. */
  reit?: boolean;
  /** The estimate is Nasdaq's consensus (the sheet labels it "EPS est (Nasdaq)"). */
  fromNasdaq?: boolean;
  /** The estimate is on a different basis from the company's headline figure. */
  epsBasis?: "gaap" | "adjusted" | null;
  /** Formatted revenue estimate ("$124.1B"), or null. */
  revenue?: string | null;
  /** Typical move, in percent (4.8 = ±4.8%), or null. */
  move?: number | null;
  /** Compass quality grade, or null. */
  grade?: Grade | null;
  /** Compass factor labels, in the order shown. */
  factors?: string[];
  /** The factors are listed under the grade on this page (the ticker sheet); otherwise the full read has them. */
  factorsBelow?: boolean;
  /** The figures are not in US dollars (estimates in yen, yuan…). */
  foreign?: boolean;
}

export interface Explained { title: string; lines: string[] }

const STAKE = 1000;

/** "$48" for a 4.8% move on $1,000: whole dollars, never a forecast. */
export const swingOn = (move: number, stake = STAKE) => `$${Math.round((stake * move) / 100).toLocaleString("en-US")}`;

const LABEL: Record<ExplainField, string> = { eps: "EPS estimate", revenue: "Revenue estimate", move: "Typical move", quality: "Quality grade" };
export const explainLabel = (f: ExplainField) => LABEL[f];

export function explainNumber(field: ExplainField, c: ExplainCtx): Explained {
  const n = c.name;
  switch (field) {
    case "eps": {
      if (c.reit) return { title: "Judged on FFO", lines: [
        `${n} is a real-estate trust (REIT). Its results come in as funds from operations (FFO) a share, which adds back what its buildings lose in value on paper.`,
        "Our data feed's estimate is a different measure (net income a share), so we don't show it as the bar.",
      ] };
      if (!c.eps || c.eps === "—") return { title: "No EPS estimate", lines: [
        `We don't have Wall Street's profit estimate for ${n} this quarter, so there's no bar to judge the result against yet.`,
        "EPS means earnings per share: the company's profit split across every share.",
      ] };
      const lines = [
        `${c.fromNasdaq ? "Analysts' average estimate, from Nasdaq's calendar, is" : "Wall Street analysts expect"} ${c.fromNasdaq ? `that ${n} earns about ${c.eps}` : `${n} to earn about ${c.eps}`} for each share this quarter. That's the bar.`,
        `If ${n} earns more, it's called a beat; less, a miss. The stock often moves on how the result compares with this bar, more than on the number itself.`,
      ];
      if (c.epsBasis) lines.push(`This estimate is the ${c.epsBasis === "gaap" ? "official (GAAP)" : "adjusted"} figure, not the one ${n} usually puts in its headline, so the two can differ.`);
      if (c.foreign) lines.push("It's in the company's home currency, not US dollars.");
      return { title: `${c.eps} a share`, lines };
    }
    case "revenue": {
      if (!c.revenue || c.revenue === "—") return { title: "No revenue estimate", lines: [
        `We don't have a sales estimate for ${n} this quarter.`,
        "Revenue is everything a company sells before any costs come out.",
      ] };
      const lines = [
        `Analysts expect ${n} to bring in about ${c.revenue} in sales this quarter, before any costs come out.`,
        "Reports are judged on sales as well as profit, so this is the second bar.",
      ];
      if (c.foreign) lines.push("It's in the company's home currency, not US dollars.");
      return { title: `${c.revenue} in sales`, lines };
    }
    case "move": {
      if (c.move == null || !Number.isFinite(c.move)) return { title: "Typical move unknown", lines: [
        `We don't have enough past reports for ${n} to say how much its stock usually moves on one.`,
      ] };
      const m = c.move.toFixed(1);
      return { title: `±${m}%`, lines: [
        `After its recent reports, ${n}'s stock has moved about ${m}% on average, up or down.`,
        `On $${STAKE.toLocaleString("en-US")} of the stock, that's a swing of about ${swingOn(c.move)} either way.`,
        "That's an average: a single report can move it much more or much less, and it says nothing about which way.",
      ] };
    }
    case "quality": {
      if (!c.grade) return { title: "No quality grade", lines: [
        `We couldn't get enough of ${n}'s financial figures to grade it.`,
      ] };
      const f = (c.factors ?? []).map((x) => x.toLowerCase());
      const from = f.length > 1 ? `${f.slice(0, -1).join(", ")} and ${f[f.length - 1]}` : f[0];
      return { title: `${c.grade} for quality`, lines: [
        `${n} scores ${aOrAn(c.grade)} ${c.grade} on our long-term quality rules, where A is strongest and F is weakest.`,
        `${from ? `It's built from ${f.length > 1 ? `${WORDS[f.length] ?? f.length} checks` : "one check"}: ${from}. ` : ""}${c.factorsBelow ? "Each check is listed below with its numbers." : "The full read shows each check with its numbers."}`,
        "It describes the business today. It isn't a prediction of the stock price, and it isn't a recommendation.",
      ] };
    }
  }
}

const WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six" };
const aOrAn = (g: string) => (/^[AEF]/.test(g) ? "an" : "a");

/** The question "Explain more" asks the AI, about this number only. */
export function explainQuestion(field: ExplainField, c: ExplainCtx, symbol: string): string {
  const e = explainNumber(field, c);
  return `In plain English for someone new to investing, explain what ${symbol}'s ${LABEL[field].toLowerCase()} (${e.title}) means for this company and its upcoming report. Use only the facts. Under 90 words. No advice.`;
}
