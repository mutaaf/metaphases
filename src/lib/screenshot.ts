// 0018: client side of "Add from a screenshot". The image is downscaled in the browser (never uploaded
// full size), sent once to our edge with the viewer's own key, and the reply is only a draft the viewer
// edits and confirms. Nothing is saved until they tap.
import { getAiSettings, usingOwnKey, type AiSettings } from "./ai";
import { BASE } from "./router";
import type { Holding } from "./store";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_EDGE = 2400;
const VISION = ["anthropic", "openai", "gemini"] as const;

/** Why a screenshot can't be read with these AI settings, or null when it can. */
export function visionBlocker(s: AiSettings = getAiSettings()): "no-key" | "no-vision" | null {
  if (!usingOwnKey(s)) return "no-key";
  return (VISION as readonly string[]).includes(s.provider) ? null : "no-vision";
}

/** A draft row as the viewer edits it (strings, so a half-typed number isn't lost). */
export interface DraftRow { s: string; v: string }

/** The rows the viewer confirmed, cleaned: a plausible ticker and a positive dollar value, repeats summed. */
export function draftToHoldings(rows: DraftRow[]): Holding[] {
  const sums = new Map<string, number>();
  for (const r of rows) {
    const s = r.s.trim().toUpperCase();
    const v = parseFloat(r.v.replace(/[$,\s]/g, ""));
    if (!/^[A-Z][A-Z0-9]{0,5}(?:[.\-][A-Z]{1,2})?$/.test(s) || !Number.isFinite(v) || v <= 0) continue;
    sums.set(s, (sums.get(s) ?? 0) + v);
  }
  return [...sums].map(([s, v]) => ({ s, v: Math.round(v * 100) / 100 }));
}

/** Add confirmed rows to what's already saved: a ticker in both is summed, everything else kept in order. */
export function mergeHoldings(saved: Holding[], add: Holding[]): Holding[] {
  const out = saved.map((h) => ({ ...h }));
  for (const a of add) {
    const hit = out.find((h) => h.s === a.s);
    if (hit) hit.v = Math.round((hit.v + a.v) * 100) / 100;
    else out.push({ ...a });
  }
  return out;
}

/** Decode, downscale to ≤ 2400 px on the long edge and re-encode as JPEG until it fits in 4 MB. */
export async function shrinkImage(file: Blob): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error("That file isn't an image. Pick a screenshot (PNG or JPEG).");
  if (file.size > 40 * 1024 * 1024) throw new Error("That image is too big to read. Try a regular screenshot.");
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error("We couldn't open that image. Try a PNG or JPEG screenshot."); }
  // A full-page capture (say 1179×9000) shrunk to fit would be too narrow to read: ask for a crop instead.
  if (bmp.height > bmp.width * 4 || bmp.width > bmp.height * 4) { bmp.close?.(); throw new Error("That screenshot is very long. Crop it to one screen of positions (send a few if you need to)."); }
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare the image. Type your holdings instead.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  for (const q of [0.85, 0.7, 0.5]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if ((url.length - url.indexOf(",") - 1) * 0.75 <= MAX_UPLOAD_BYTES) return url;
  }
  throw new Error("That screenshot is too big, even shrunk. Try cropping it.");
}

export async function readScreenshot(image: string, signal?: AbortSignal): Promise<{ holdings: Holding[]; warnings: string[] }> {
  const s = getAiSettings();
  const r = await fetch(`${BASE}/api/ai/vision`, {
    method: "POST", signal,
    headers: { "content-type": "application/json", "x-mp-key": s.key },
    body: JSON.stringify({ provider: s.provider, model: s.model || undefined, image }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "We couldn't read that screenshot. Try again in a moment.");
  return { holdings: Array.isArray(j.holdings) ? j.holdings : [], warnings: Array.isArray(j.warnings) ? j.warnings : [] };
}
