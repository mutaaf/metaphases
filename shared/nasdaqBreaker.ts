// 0233: Nasdaq answered 520 to every read for three days (Dec 25–27) and each uncached sheet and calendar week still
// spent subrequests and seconds on calls that were bound to fail. A circuit breaker in isolate memory (never stored):
// after BREAKER_FAILS 5xx answers within BREAKER_WINDOW_MS it opens, every call is skipped for BREAKER_COOLDOWN_MS,
// then one call goes out as a probe. A good answer closes it; a 5xx keeps it open for another cooldown.
//
// A skipped call fails with the last error Nasdaq gave (`api.nasdaq.com 520`), so every caller takes the same fallback
// path, with the same warning, that the 520 itself would have produced. Nothing a reader sees changes.

export const BREAKER_FAILS = 3;
export const BREAKER_WINDOW_MS = 60_000;
export const BREAKER_COOLDOWN_MS = 60_000;

export type Breaker = {
  /** Times of recent 5xx answers (within the window). */
  fails: number[];
  /** When the breaker opened (null: closed). */
  openSince: number | null;
  /** When the next probe may go out (only while open). */
  probeAt: number;
  /** A probe is in flight. */
  probing: boolean;
  /** The failure skipped calls replay. */
  lastError: string;
};

export const newBreaker = (): Breaker => ({ fails: [], openSince: null, probeAt: 0, probing: false, lastError: "api.nasdaq.com 520" });

/** What a call may do now: go (closed), probe (the one call let through while open) or skip. */
export function breakerGate(b: Breaker, now: number): "go" | "probe" | "skip" {
  if (b.openSince == null) return "go";
  // A probe that never reported back (an isolate cut short) doesn't hold the breaker shut for good.
  if (now >= b.probeAt && (!b.probing || now >= b.probeAt + BREAKER_COOLDOWN_MS)) {
    b.probing = true;
    b.probeAt = now;
    return "probe";
  }
  return "skip";
}

/** How a finished call went: a good answer (any 2xx, or a 4xx: Nasdaq is up and said no), a 5xx, or neither (timeout, refused). */
export type Outcome = "up" | "down" | "unknown";

/** Classify a call's error the way the worker's Nasdaq helpers phrase them (`api.nasdaq.com 520`). */
export function outcomeOf(err: unknown): Outcome {
  const m = /^api\.nasdaq\.com (\d{3})$/.exec(String((err as Error)?.message ?? ""));
  if (!m) return err instanceof SyntaxError ? "up" : "unknown";
  return m[1].startsWith("5") ? "down" : "up";
}

/**
 * Record a finished call. `probe` marks the one call `breakerGate` let through while open: while the breaker is open,
 * only the probe's result counts (review of #458: a late answer from a call sent before it opened must not reschedule
 * the probe). A good answer from any call still closes it.
 */
export function breakerRecord(b: Breaker, now: number, outcome: Outcome, message?: string, probe = false): void {
  if (outcome === "up") {
    b.fails = [];
    b.openSince = null;
    b.probing = false;
    return;
  }
  if (b.openSince != null) {
    if (!probe) return;
    // A failed (or unanswered) probe: shut for another cooldown. Skipped calls now replay what the probe saw, so a
    // Nasdaq that times out reads as unanswered (loud), as a real timeout would, not as the 520 it gave earlier.
    b.probing = false;
    b.probeAt = now + BREAKER_COOLDOWN_MS;
    if (message) b.lastError = message;
    return;
  }
  if (outcome !== "down") return;
  if (message) b.lastError = message;
  b.fails = b.fails.filter((t) => now - t < BREAKER_WINDOW_MS && t <= now);
  b.fails.push(now);
  if (b.fails.length >= BREAKER_FAILS) {
    b.openSince = now;
    b.probeAt = now + BREAKER_COOLDOWN_MS;
    b.probing = false;
    b.fails = [];
  }
}

/** The error a skipped call throws: the last failure Nasdaq gave, marked as not sent. */
export class BreakerOpen extends Error {
  constructor(message: string) { super(message); this.name = "BreakerOpen"; }
}

/**
 * Run one Nasdaq call through the breaker. `bypass` (the /api/health probe) always goes out and still records what it
 * saw, so health keeps reading Nasdaq every five minutes and can close the breaker.
 */
export async function guarded<T>(b: Breaker, clock: () => number, fn: () => Promise<T>, opts: { bypass?: boolean } = {}): Promise<T> {
  const gate = opts.bypass ? "go" : breakerGate(b, clock());
  if (gate === "skip") throw new BreakerOpen(b.lastError);
  // The health probe counts as a probe too: it can re-shut or close an open breaker.
  const probe = gate === "probe" || (!!opts.bypass && b.openSince != null);
  try {
    const v = await fn();
    breakerRecord(b, clock(), "up", undefined, probe);
    return v;
  } catch (e) {
    breakerRecord(b, clock(), outcomeOf(e), String((e as Error)?.message ?? e), probe);
    throw e;
  }
}

/** For /api/health: whether the breaker is open and since when. */
export function breakerState(b: Breaker): { scope: "isolate"; open: boolean; since?: string } {
  // Review of #458: this is the isolate that answered /api/health; others may differ.
  return b.openSince == null ? { scope: "isolate", open: false } : { scope: "isolate", open: true, since: new Date(b.openSince).toISOString() };
}

/** The worker's one breaker (isolate memory). Tests reset it before each test (tests/unit/setup.ts). */
export const NQ_BREAKER = newBreaker();
export function resetBreaker(b: Breaker = NQ_BREAKER): void { Object.assign(b, newBreaker()); }
