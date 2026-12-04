// 0071: company logos are full-size PNGs from Finnhub's CDN (up to 85 KB each) drawn at 40 px or less. A phone's
// first visit used to ask for ~45 of them before `load`, about 1.4 MB. A tile now asks for its logo only when it
// comes near the screen, and before `load` at most FIRST_LOAD_LOGOS of them start; the rest wait for `load`.
export const FIRST_LOAD_LOGOS = 12;
/** How near the screen (px) a tile has to come before it asks for its logo. */
export const LOGO_MARGIN = "200px";

/** A first-come budget of logo starts before `load`. `request(go)` calls `go` now or after `load`; it returns a cancel. */
export function makeLogoGate(cap: number, isLoaded: () => boolean, onLoad: (fn: () => void) => void) {
  let started = 0;
  let hooked = false;
  const waiting = new Set<() => void>();
  return function request(go: () => void): () => void {
    if (isLoaded()) { go(); return () => {}; }
    if (started < cap) { started++; go(); return () => {}; }
    waiting.add(go);
    if (!hooked) {
      hooked = true;
      onLoad(() => { const w = [...waiting]; waiting.clear(); w.forEach((f) => f()); });
    }
    return () => { waiting.delete(go); };
  };
}

export const requestLogo = makeLogoGate(
  FIRST_LOAD_LOGOS,
  () => typeof document === "undefined" || document.readyState === "complete",
  (fn) => window.addEventListener("load", fn, { once: true }),
);
