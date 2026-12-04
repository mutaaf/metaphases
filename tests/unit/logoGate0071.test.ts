import { describe, expect, it } from "vitest";
import { FIRST_LOAD_LOGOS, makeLogoGate } from "../../src/lib/logoGate";

describe("0071 logo gate", () => {
  const setup = (cap = 3) => {
    let loaded = false; let fire: () => void = () => {};
    const gate = makeLogoGate(cap, () => loaded, (fn) => { fire = fn; });
    return { gate, load: () => { loaded = true; fire(); } };
  };

  it("lets at most the cap start before load, then the rest on load", () => {
    const { gate, load } = setup(3);
    const started: number[] = [];
    for (let i = 0; i < 7; i++) gate(() => started.push(i));
    expect(started).toEqual([0, 1, 2]);
    load();
    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("starts everything at once after load", () => {
    const { gate, load } = setup(1);
    load();
    const started: number[] = [];
    for (let i = 0; i < 20; i++) gate(() => started.push(i));
    expect(started).toHaveLength(20);
  });

  it("a cancelled wait (tile unmounted) never starts", () => {
    const { gate, load } = setup(1);
    const started: string[] = [];
    gate(() => started.push("a"));
    const cancel = gate(() => started.push("b"));
    gate(() => started.push("c"));
    cancel();
    load();
    expect(started).toEqual(["a", "c"]);
  });

  it("the first-load budget is the ticket's 12", () => expect(FIRST_LOAD_LOGOS).toBe(12));
});
