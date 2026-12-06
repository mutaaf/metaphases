// 0149: an upcoming EPS consensus on another basis from the per-share figure the company headlines. Chewy's $0.19
// "Street expects" is a real consensus on GAAP diluted EPS, while every Chewy release (and every headline on report day)
// leads with adjusted EPS ($0.36 last quarter). No feed field says which basis an estimate is on, and a ratio alone
// can't prove it, so the list is curated by hand from each company's release: `data/eps-basis.json`, checked by
// `validateBasis`. A listed estimate is labelled with its basis wherever it's quoted, beside one line saying the company
// headlines a different figure. The other basis's consensus is never invented.

export type EpsBasisName = "gaap" | "adjusted";
export interface EpsBasisEntry {
  /** The basis of the consensus in our data. */
  estimate: EpsBasisName;
  /** The basis the company's release leads with. */
  headline: EpsBasisName;
  /** The 8-K or 6-K accession number carrying the release. */
  filing: string;
  /** https URL of the release or the filing's exhibit. */
  source: string;
  checked: string; // YYYY-MM-DD the source was read
  note?: string;
}
export type EpsBasisList = Record<string, EpsBasisEntry>;

/** The short label for an estimate's basis: "GAAP" / "adjusted". */
export const BASIS_LABEL: Record<EpsBasisName, string> = { gaap: "GAAP", adjusted: "adjusted" };

/** `sym`'s entry, when its estimate is on another basis from its headline figure. */
export function estimateBasis(all: EpsBasisList, sym: string): EpsBasisEntry | undefined {
  const b = Object.prototype.hasOwnProperty.call(all, sym) && !sym.startsWith("_") ? all[sym] : undefined;
  return b && b.estimate !== b.headline ? b : undefined;
}

/** The one line that goes beside a labelled estimate. Never names a figure for the other basis. */
export function basisNote(name: string, b: Pick<EpsBasisEntry, "estimate" | "headline">): string {
  return `This estimate is on ${b.estimate === "gaap" ? "GAAP (official) earnings a share" : "adjusted earnings a share"}. ${name} headlines ${b.headline === "adjusted" ? "adjusted EPS (one-off items taken out)" : "GAAP EPS"}, a different figure, so its headline number on report day won't line up with this estimate.`;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;
const SYM = /^[A-Z][A-Z.\-]{0,9}$/;
const BASES = new Set(["gaap", "adjusted"]);

/** Problems with the basis list (empty = fine). */
export function validateBasis(raw: unknown, today: string): string[] {
  const out: string[] = [];
  if (!raw || typeof raw !== "object") return ["the file must be an object of symbol → entry"];
  for (const [sym, v] of Object.entries(raw as Record<string, unknown>)) {
    if (sym.startsWith("_")) continue;
    if (!SYM.test(sym)) out.push(`${sym}: not a ticker symbol`);
    const e = v as Partial<EpsBasisEntry>;
    if (!e || typeof e !== "object") { out.push(`${sym}: entry must be an object`); continue; }
    if (!BASES.has(e.estimate as string) || !BASES.has(e.headline as string)) out.push(`${sym}: estimate and headline must each be "gaap" or "adjusted"`);
    else if (e.estimate === e.headline) out.push(`${sym}: the estimate is on the headline basis already, so it needs no entry`);
    if (typeof e.filing !== "string" || !ACCESSION.test(e.filing)) out.push(`${sym}: filing must be an 8-K/6-K accession number`);
    if (typeof e.source !== "string" || !e.source.startsWith("https://")) out.push(`${sym}: source must be an https URL of the release`);
    if (typeof e.checked !== "string" || !ISO.test(e.checked)) out.push(`${sym}: checked must be YYYY-MM-DD`);
    else if (e.checked > today) out.push(`${sym}: checked ${e.checked} is in the future`);
  }
  return out;
}

/** The Read's estimate bullet with the estimate's basis named, then the basis line. `line` is `readEstimate`'s bullet
 * (or null when it had nothing to compare); `est` is the estimate as text ("$0.19"). */
export function readBasis(name: string, line: string | null, est: string, b: Pick<EpsBasisEntry, "estimate" | "headline">): string {
  const tag = BASIS_LABEL[b.estimate];
  const head = line && line.startsWith(`Wall Street expects ${est} a share`)
    ? line.replace(`Wall Street expects ${est} a share`, `Wall Street expects ${est} a share on a ${tag} basis`)
    : `Wall Street expects ${est} a share on a ${tag} basis.${line ? ` ${line}` : ""}`;
  return `${head} ${basisNote(name, b)}`;
}
