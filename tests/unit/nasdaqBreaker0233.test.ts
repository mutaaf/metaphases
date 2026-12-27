import { describe, expect, it } from "vitest";
import { BREAKER_COOLDOWN_MS, BreakerOpen, breakerState, guarded, newBreaker, outcomeOf } from "../../shared/nasdaqBreaker";
import { readFailure } from "../../shared/nasdaqHealth";

// 0233: a counting Nasdaq stub and a fake clock. A "sheet read" is three Nasdaq calls (past dates plus two days).
function rig(status: () => number) {
  let now = Date.parse("2026-12-27T12:00:00Z");
  let calls = 0;
  const b = newBreaker();
  const call = (opts?: { bypass?: boolean }) => guarded(b, () => now, async () => {
    calls++;
    const s = status();
    if (s >= 400) throw new Error(`api.nasdaq.com ${s}`);
    return { data: { rows: [] } };
  }, opts);
  const sheet = () => Promise.allSettled([call(), call(), call()]);
  return { b, call, sheet, calls: () => calls, tick: (ms: number) => { now += ms; } };
}

describe("0233 Nasdaq circuit breaker", () => {
  it("a single 520 does not open it", async () => {
    let s = 520;
    const r = rig(() => s);
    await r.call().catch(() => {});
    s = 200;
    expect(breakerState(r.b).open).toBe(false);
    await r.call();
    expect(r.calls()).toBe(2);
  });

  it("opens after a sheet's worth of 520s; later reads in the minute make zero Nasdaq calls and replay the 520", async () => {
    const r = rig(() => 520);
    await r.sheet();
    expect(r.calls()).toBe(3);
    expect(breakerState(r.b)).toEqual({ scope: "isolate", open: true, since: "2026-12-27T12:00:00.000Z" });
    for (let i = 0; i < 5; i++) { r.tick(10_000); await r.sheet(); }
    expect(r.calls()).toBe(3);
    const err = await r.call().catch((e) => e);
    expect(err).toBeInstanceOf(BreakerOpen);
    // Same message as Nasdaq's own failure, so every caller takes the fallback (and warning) a 520 takes.
    expect(err.message).toBe("api.nasdaq.com 520");
    expect(readFailure(err)).toBe("api.nasdaq.com 520");
    expect(outcomeOf(err)).toBe("down");
  });

  it("sends one probe after the cooldown; a 520 probe keeps it shut another minute", async () => {
    const r = rig(() => 520);
    await r.sheet();
    r.tick(BREAKER_COOLDOWN_MS);
    await r.sheet();
    expect(r.calls()).toBe(4); // one probe, the other two skipped
    expect(breakerState(r.b).open).toBe(true);
    r.tick(30_000);
    await r.sheet();
    expect(r.calls()).toBe(4);
    r.tick(30_000);
    await r.sheet();
    expect(r.calls()).toBe(5);
  });

  it("a recovered Nasdaq closes it on the next probe and sheets return to the Nasdaq path", async () => {
    let s = 520;
    const r = rig(() => s);
    await r.sheet();
    s = 200;
    r.tick(BREAKER_COOLDOWN_MS);
    await r.call(); // the probe
    expect(breakerState(r.b).open).toBe(false);
    await r.sheet();
    expect(r.calls()).toBe(7);
  });

  it("the health probe bypasses it and can close it; a 4xx is an answer, a timeout is not a 5xx", async () => {
    let s = 520;
    const r = rig(() => s);
    await r.sheet();
    s = 404;
    await r.call({ bypass: true }).catch(() => {});
    expect(r.calls()).toBe(4);
    expect(breakerState(r.b).open).toBe(false);
    expect(outcomeOf(new Error("The operation was aborted due to timeout"))).toBe("unknown");
    expect(outcomeOf(new SyntaxError("bad json"))).toBe("up");
  });

  it("a probe that times out makes skipped calls read as unanswered (a timeout), not as the old 520", async () => {
    let fail = () => new Error("api.nasdaq.com 520");
    let now = 0, calls = 0;
    const b = newBreaker();
    const call = () => guarded(b, () => now, async () => { calls++; throw fail(); });
    await Promise.allSettled([call(), call(), call()]);
    fail = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    now += BREAKER_COOLDOWN_MS;
    await call().catch(() => {});
    expect(calls).toBe(4);
    const err = await call().catch((e) => e);
    expect(calls).toBe(4);
    expect(err).toBeInstanceOf(BreakerOpen);
    expect(readFailure(err)).toBe("timeout");
    expect(outcomeOf(err)).toBe("unknown");
  });

  it("a late answer from a call sent before it opened doesn't reschedule the probe; a stuck probe is retried", async () => {
    let now = 0;
    const b = newBreaker();
    let release!: () => void;
    const late = guarded(b, () => now, () => new Promise<never>((_, no) => { release = () => no(new Error("api.nasdaq.com 520")); }));
    await Promise.allSettled([0, 1, 2].map(() => guarded(b, () => now, async () => { throw new Error("api.nasdaq.com 520"); })));
    expect(breakerState(b).open).toBe(true);
    now += BREAKER_COOLDOWN_MS;
    let probes = 0;
    const stuck = guarded(b, () => now, () => { probes++; return new Promise<never>(() => {}); });
    void stuck;
    release();
    await late.catch(() => {});
    expect(b.probing).toBe(true); // the late 520 didn't touch the in-flight probe
    now += BREAKER_COOLDOWN_MS - 1;
    await guarded(b, () => now, async () => { probes++; return 1; }).catch(() => {});
    expect(probes).toBe(1);
    now += 1; // a full cooldown past the stuck probe: another goes out, and its answer closes the breaker
    await guarded(b, () => now, async () => { probes++; return 1; });
    expect(probes).toBe(2);
    expect(breakerState(b).open).toBe(false);
  });

  it("5xx answers spread over more than a minute don't open it", async () => {
    let s = 520;
    const r = rig(() => s);
    for (let i = 0; i < 4; i++) { await r.call().catch(() => {}); r.tick(31_000); }
    expect(breakerState(r.b).open).toBe(false);
    s = 200;
  });
});

describe("0233 wiring", () => {
  it("every Nasdaq URL in the worker is fetched through nqCall, and /api/health reports the breaker", async () => {
    const { readFileSync } = await import("node:fs");
    const lines = readFileSync(new URL("../../worker/index.ts", import.meta.url), "utf8").split("\n");
    const urls = lines.map((l, i) => [l, i] as const).filter(([l]) => l.includes("https://api.nasdaq.com/api/"));
    expect(urls.length).toBeGreaterThanOrEqual(6);
    for (const [l, i] of urls) expect(`${lines[i - 1]}\n${l}`, `worker/index.ts:${i + 1}`).toMatch(/nqCall\(/);
    // Only the health probe bypasses it.
    expect(lines.filter((l) => l.includes("bypass: true")).length).toBe(1);
    expect(lines.some((l) => l.includes("nasdaqBreaker: breakerState(NQ_BREAKER)"))).toBe(true);
    // Review of #458: a skipped call's failure marker lasts until the next probe, not 15 minutes.
    expect(lines.filter((l) => /putJson\((NQ_MOVED_FAIL|nqSurpriseFail)\(/.test(l)).every((l) => l.includes("nqFailTtl("))).toBe(true);
  });
});
