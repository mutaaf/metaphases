// 0018: read a broker screenshot into holdings, on the viewer's own key only.
//
//   POST /api/ai/vision  {provider: anthropic|openai|gemini, model?, image: "data:image/jpeg;base64,…"}  + x-mp-key
//        → {holdings: [{s, v}], warnings: string[]}  |  {error}
//
// The image arrives already downscaled by the browser (≤ 4 MB), goes straight to the provider for this one
// call and is never stored, cached or logged, and neither is the key. The free brain has no vision model we
// trust for numbers, so without a key the answer is "needs your own key". The reply is only a draft: the
// client always shows an editable confirmation table and saves nothing until the viewer taps.
import { describeError, PROVIDERS, ProviderError, type ProviderId } from "./providers";

export type VisionProvider = "anthropic" | "openai" | "gemini";
export const VISION_PROVIDERS: VisionProvider[] = ["anthropic", "openai", "gemini"];
export const isVisionProvider = (p: unknown): p is VisionProvider => typeof p === "string" && (VISION_PROVIDERS as string[]).includes(p);

/** 4 MB of image is ~5.4 MB of base64; leave room for the JSON around it. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_VISION_BODY = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4096;
export const MAX_ROWS = 60;
const MAX_VALUE = 1e9;

export const VISION_PROMPT = [
  "This is a screenshot of someone's brokerage or retirement account.",
  "List every position you can read: its ticker symbol and its current market value in US dollars.",
  "Use the dollar value of the position (market value / current value / equity), not the share count, price, cost basis or gain.",
  "Skip cash, pending orders, totals and anything whose ticker you can't read. Never guess a ticker or a number.",
  'Reply with JSON only, exactly this shape: {"holdings":[{"symbol":"VOO","value":25000.12}]}. If you can\'t read any position, reply {"holdings":[]}.',
].join(" ");

/** Split a data URL into its media type and base64 payload, or null if it isn't a small JPEG/PNG/WebP. */
export function parseDataUrl(url: unknown): { mediaType: string; data: string } | null {
  if (typeof url !== "string") return null;
  const m = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/);
  if (!m) return null;
  const bytes = Math.floor((m[2].length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES || bytes < 16) return null;
  return { mediaType: m[1], data: m[2] };
}

export function buildVisionRequest(provider: VisionProvider, key: string, model: string, image: { mediaType: string; data: string }): { url: string; init: RequestInit } {
  const p = PROVIDERS[provider];
  if (provider === "anthropic") {
    return {
      url: `${p.base}/messages`,
      init: {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model, max_tokens: 4000,
          messages: [{ role: "user", content: [
            { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
            { type: "text", text: VISION_PROMPT },
          ] }],
        }),
      },
    };
  }
  const body: Record<string, unknown> = {
    model,
    messages: [{ role: "user", content: [
      { type: "text", text: VISION_PROMPT },
      { type: "image_url", image_url: { url: `data:${image.mediaType};base64,${image.data}` } },
    ] }],
  };
  const reasoning = (provider === "openai" && /^(gpt-5|o\d)/.test(model)) || (provider === "gemini" && /^gemini-(2\.5|[3-9])/.test(model));
  if (reasoning) body.reasoning_effort = "low";
  else body.max_tokens = 4000;
  return {
    url: `${p.base}/chat/completions`,
    init: { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) },
  };
}

/** The model's text from a provider's (non-streaming) reply. */
export function visionText(j: any): string {
  if (Array.isArray(j?.content)) return j.content.filter((c: any) => c?.type === "text").map((c: any) => c.text ?? "").join(""); // Anthropic
  const c = j?.choices?.[0]?.message?.content; // OpenAI-compatible
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((x: any) => (typeof x?.text === "string" ? x.text : "")).join("");
  return "";
}

const num = (v: unknown): number => {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return NaN;
  const t = v.replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  const k = /k$/i.test(t);
  const n = parseFloat(k ? t.slice(0, -1) : t);
  return k ? n * 1000 : n;
};

/**
 * Validate what the model said into holdings. Anything that isn't a plausible ticker with a positive dollar value
 * is dropped (and counted in `skipped`), repeats are summed, and at most 60 rows survive. Pure; unit-tested.
 */
export function parseVisionHoldings(text: string): { holdings: { s: string; v: number }[]; skipped: number } {
  let raw = String(text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  let rows: unknown[] = [];
  try {
    const j = JSON.parse(a >= 0 && b > a ? raw.slice(a, b + 1) : raw);
    rows = Array.isArray(j) ? j : Array.isArray(j?.holdings) ? j.holdings : [];
  } catch {
    const s = raw.indexOf("["), e = raw.lastIndexOf("]");
    try { const j = JSON.parse(raw.slice(s, e + 1)); if (Array.isArray(j)) rows = j; } catch { rows = []; }
    // A reply cut off mid-list still holds whole rows: keep each complete {…} object.
    if (!rows.length) for (const m of raw.matchAll(/\{[^{}]*\}/g)) { try { rows.push(JSON.parse(m[0])); } catch { /* a partial row */ } }
  }
  const sums = new Map<string, number>();
  let skipped = 0;
  for (const r of rows) {
    const o = (r ?? {}) as Record<string, unknown>;
    // Fidelity marks its cash sweep "SPAXX**"; a class share may come back "BRK/B" or "BRK B".
    const sym = String(o.symbol ?? o.ticker ?? o.s ?? "").trim().toUpperCase().replace(/\*+$/, "").replace(/[/ ]/g, ".");
    const v = num(o.value ?? o.v ?? o.marketValue ?? o.market_value);
    if (!/^[A-Z][A-Z0-9]{0,5}(?:[.\-][A-Z]{1,2})?$/.test(sym) || !Number.isFinite(v) || v <= 0 || v > MAX_VALUE) { skipped++; continue; }
    sums.set(sym, (sums.get(sym) ?? 0) + v);
  }
  const holdings = [...sums].slice(0, MAX_ROWS).map(([s, v]) => ({ s, v: Math.round(v * 100) / 100 }));
  return { holdings, skipped: skipped + Math.max(0, sums.size - MAX_ROWS) };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Handles POST /api/ai/vision once the caller has applied the per-IP cap. */
export async function handleVision(req: Request): Promise<Response> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_VISION_BODY) return json({ error: "That screenshot is too big. Try a smaller one (under 4 MB)." }, 413);
  const text = await req.text();
  if (text.length > MAX_VISION_BODY) return json({ error: "That screenshot is too big. Try a smaller one (under 4 MB)." }, 413);
  let body: Record<string, any> | null = null;
  try { body = JSON.parse(text); } catch { body = null; }
  const key = req.headers.get("x-mp-key") ?? "";
  if (!body || !isVisionProvider(body.provider) || !key) return json({ error: "Reading a screenshot needs your own Anthropic, OpenAI or Google key. Add one in AI settings." }, 400);
  const provider: VisionProvider = body.provider;
  const image = parseDataUrl(body.image);
  if (!image) return json({ error: "That doesn't look like a screenshot we can read. Use a PNG or JPEG under 4 MB." }, 400);
  const model = typeof body.model === "string" && body.model && body.model.length < 120 ? body.model : PROVIDERS[provider].fallbackModel ?? "";
  if (!model) return json({ error: "Choose a model in AI settings." }, 400);
  try {
    const { url, init } = buildVisionRequest(provider, key, model, image);
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
    // A 400 here is almost always a model that can't take images (or an image it refused), not a network blip.
    if (r.status === 400) return json({ error: `${PROVIDERS[provider].label} couldn't read an image with ${model}. Pick another model in AI settings, or try a PNG or JPEG.` }, 502);
    if (!r.ok) throw new ProviderError(r.status);
    const reply = await r.json() as any;
    const { holdings, skipped } = parseVisionHoldings(visionText(reply));
    const warnings: string[] = [];
    if (reply?.stop_reason === "max_tokens" || reply?.choices?.[0]?.finish_reason === "length") warnings.push("The answer was cut short, so some positions near the bottom may be missing. Check the list against your screenshot.");
    if (skipped) warnings.push(`${skipped === 1 ? "One line" : `${skipped} lines`} couldn't be read as a ticker and a dollar value, so ${skipped === 1 ? "it was" : "they were"} left out.`);
    return json({ holdings, warnings });
  } catch (e) {
    return json({ error: describeError(provider as ProviderId, e) }, 502);
  }
}
