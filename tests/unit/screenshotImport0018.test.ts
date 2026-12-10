// 0018: a broker screenshot becomes draft holdings on the viewer's own key; the key and image are never kept.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { handleAi } from "../../worker/ai";
import { buildVisionRequest, MAX_IMAGE_BYTES, parseDataUrl, parseVisionHoldings, visionText } from "../../worker/ai/vision";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/vision/${n}`, import.meta.url), "utf8"));
const SECRET = "sk-ant-SECRET-vision-123";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

describe("three broker styles", () => {
  it("Robinhood-style (Anthropic): $ and commas, K suffix, extra fields ignored", () => {
    const r = parseVisionHoldings(visionText(fx("robinhood-style.json")));
    expect(r.holdings).toEqual([{ s: "VOO", v: 25012.4 }, { s: "NVDA", v: 3104.88 }, { s: "AAPL", v: 4021.5 }, { s: "TSLA", v: 1200 }]);
    expect(r.skipped).toBe(0);
  });
  it("Fidelity-style (OpenAI): fenced JSON, SPAXX** sweep, BRK/B class share", () => {
    const r = parseVisionHoldings(visionText(fx("fidelity-style.json")));
    expect(r.holdings).toEqual([{ s: "SPAXX", v: 1520.33 }, { s: "FXAIX", v: 18250 }, { s: "BRK.B", v: 6400 }, { s: "QQQ", v: 12000 }]);
  });
  it("Schwab-style (Gemini): prose around the JSON, a fund in two accounts summed, unreadable rows skipped", () => {
    const r = parseVisionHoldings(visionText(fx("schwab-style.json")));
    expect(r.holdings).toEqual([{ s: "SCHD", v: 10000.5 }, { s: "MSFT", v: 5230.1 }]);
    expect(r.skipped).toBe(2);
  });
});

describe("parseVisionHoldings never invents", () => {
  it("garbage, negatives, absurd values and non-tickers are dropped", () => {
    expect(parseVisionHoldings("I can't read this image.").holdings).toEqual([]);
    const r = parseVisionHoldings(JSON.stringify({ holdings: [{ symbol: "AAPL", value: -5 }, { symbol: "VOO", value: 2e9 }, { symbol: "Apple Inc", value: 100 }, { symbol: "VTI", value: "n/a" }] }));
    expect(r.holdings).toEqual([]);
    expect(r.skipped).toBe(4);
  });
  it("caps at 60 rows", () => {
    const rows = Array.from({ length: 70 }, (_, i) => ({ symbol: `A${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, value: 10 }));
    const r = parseVisionHoldings(JSON.stringify({ holdings: rows }));
    expect(r.holdings).toHaveLength(60);
    expect(r.skipped).toBe(10);
  });
});

describe("image and request shaping", () => {
  it("accepts small PNG/JPEG/WebP data URLs only, ≤ 4 MB", () => {
    expect(parseDataUrl(PNG)?.mediaType).toBe("image/png");
    expect(parseDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBeNull();
    expect(parseDataUrl("https://example.com/a.png")).toBeNull();
    expect(parseDataUrl(`data:image/jpeg;base64,${"A".repeat(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8)}`)).toBeNull();
  });
  it("sends the key only as the provider's auth header, to the fixed base URL", () => {
    const img = parseDataUrl(PNG)!;
    const a = buildVisionRequest("anthropic", SECRET, "claude-haiku-5-5", img);
    expect(a.url).toBe("https://api.anthropic.com/v1/messages");
    expect((a.init.headers as Record<string, string>)["x-api-key"]).toBe(SECRET);
    expect(String(a.init.body)).not.toContain(SECRET);
    expect(JSON.parse(String(a.init.body)).messages[0].content[0]).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/png" } });
    const o = buildVisionRequest("openai", SECRET, "gpt-5-mini", img);
    expect(o.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(JSON.parse(String(o.init.body))).toMatchObject({ reasoning_effort: "low" });
    expect(String(o.init.body)).not.toContain(SECRET);
    const g = buildVisionRequest("gemini", SECRET, "gemini-2.5-flash", img);
    expect(g.url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(JSON.parse(String(g.init.body)).messages[0].content[1].image_url.url).toBe(PNG);
  });
});

describe("/api/ai/vision", () => {
  const store = new Map<string, string>();
  const logs: string[] = [];
  const mk = (body: unknown, key: string | null = SECRET) => new Request("https://x/metaphases/api/ai/vision", { method: "POST", headers: { "cf-connecting-ip": "9.9.9.9", ...(key ? { "x-mp-key": key } : {}) }, body: JSON.stringify(body) });
  beforeEach(() => {
    store.clear(); logs.length = 0;
    (globalThis as any).caches = { default: { match: async (r: Request) => (store.has(r.url) ? new Response(store.get(r.url)) : undefined), put: async (r: Request, res: Response) => { store.set(r.url, await res.text()); } } };
    for (const k of ["log", "error", "warn", "info", "debug"] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("without a key (or on the free brain) it says it needs your own key and calls nobody", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    for (const req of [mk({ provider: "anthropic", image: PNG }, null), mk({ provider: "edge", image: PNG }), mk({ provider: "xai", image: PNG })]) {
      const res = (await handleAi("/api/ai/vision", req, {}))!;
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/needs your own Anthropic, OpenAI or Google key/);
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("returns validated draft holdings plus a warning for skipped lines", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(fx("schwab-style.json")), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const res = (await handleAi("/api/ai/vision", mk({ provider: "gemini", model: "gemini-2.5-flash", image: PNG }), {}))!;
    const j = await res.json();
    expect(res.status).toBe(200);
    expect(j.holdings).toEqual([{ s: "SCHD", v: 10000.5 }, { s: "MSFT", v: 5230.1 }]);
    expect(j.warnings[0]).toMatch(/2 lines couldn't be read/);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("rejects a non-image and never echoes, logs or caches the key or the image", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`denied ${SECRET}`, { status: 401 })));
    const bad = (await handleAi("/api/ai/vision", mk({ provider: "anthropic", image: "data:text/html;base64,PGgxPg==" }), {}))!;
    expect(bad.status).toBe(400);
    const res = (await handleAi("/api/ai/vision", mk({ provider: "anthropic", image: PNG }), {}))!;
    const text = await res.text();
    expect(text).toContain("didn't accept that key");
    expect(text).not.toContain(SECRET);
    const kept = [logs.join("\n"), ...store.keys(), ...store.values()].join("\n");
    expect(kept).not.toContain(SECRET);
    expect(kept).not.toContain("iVBORw0KGgo");
  });

  it("is capped per IP per hour", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fx("robinhood-style.json")), { status: 200 })));
    let last: Response | null = null;
    for (let i = 0; i < 21; i++) last = await handleAi("/api/ai/vision", mk({ provider: "anthropic", image: PNG }), {});
    expect(last!.status).toBe(429);
  });
});

describe("0018 review follow-ups", () => {
  const store = new Map<string, string>();
  const mk = (body: unknown, extra: Record<string, string> = {}) => new Request("https://x/metaphases/api/ai/vision", { method: "POST", headers: { "cf-connecting-ip": "8.8.8.8", "x-mp-key": SECRET, ...extra }, body: JSON.stringify(body) });
  beforeEach(() => {
    store.clear();
    (globalThis as any).caches = { default: { match: async (r: Request) => (store.has(r.url) ? new Response(store.get(r.url)) : undefined), put: async (r: Request, res: Response) => { store.set(r.url, await res.text()); } } };
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("a cut-off reply keeps every whole row and warns", async () => {
    const cut = { content: [{ type: "text", text: '{"holdings":[{"symbol":"VOO","value":100},{"symbol":"QQQ","value":200},{"symbol":"AA' }], stop_reason: "max_tokens" };
    expect(parseVisionHoldings(visionText(cut)).holdings).toEqual([{ s: "VOO", v: 100 }, { s: "QQQ", v: 200 }]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(cut), { status: 200 })));
    const j = await (await handleAi("/api/ai/vision", mk({ provider: "anthropic", image: PNG }), {}))!.json();
    expect(j.holdings).toHaveLength(2);
    expect(j.warnings.join(" ")).toMatch(/cut short/);
  });

  it("a provider 400 says the model can't read images, not 'try again'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`no images ${SECRET}`, { status: 400 })));
    const res = (await handleAi("/api/ai/vision", mk({ provider: "openai", model: "gpt-3.5-turbo", image: PNG }), {}))!;
    const t = await res.text();
    expect(t).toMatch(/couldn't read an image with gpt-3.5-turbo/);
    expect(t).not.toContain(SECRET);
  });

  it("an oversize body is refused before any provider call", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    const res = (await handleAi("/api/ai/vision", mk({ provider: "anthropic", image: PNG }, { "content-length": String(10 * 1024 * 1024) }), {}))!;
    expect(res.status).toBe(413);
    expect(f).not.toHaveBeenCalled();
  });

  it("visionText reads array content parts", () => {
    expect(visionText({ choices: [{ message: { content: [{ type: "text", text: '{"holdings":' }, { type: "text", text: "[]}" }] } }] })).toBe('{"holdings":[]}');
  });
});
