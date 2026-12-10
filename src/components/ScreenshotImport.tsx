// 0018: "Add from a screenshot" in My Money (Compass). Pick or paste a broker screenshot → your own AI key reads
// it → an editable table you confirm. Nothing is saved without a tap; the image is never stored anywhere.
import { useEffect, useRef, useState } from "react";
import { openAiSettings, PROVIDER_INFO, useAiSettings } from "../lib/ai";
import { money } from "../lib/format";
import { draftToHoldings, mergeHoldings, readScreenshot, shrinkImage, visionBlocker, type DraftRow } from "../lib/screenshot";
import { actions, type Holding } from "../lib/store";
import { MoonLoader } from "./ai/mount";
import { Notice } from "./bits";

type St = { k: "idle" } | { k: "reading" } | { k: "review"; rows: DraftRow[]; warnings: string[] } | { k: "error"; msg: string };

export function ScreenshotImport({ holdings, onSaved }: { holdings: Holding[]; onSaved: (h: Holding[]) => void }) {
  const ai = useAiSettings();
  const blocker = visionBlocker(ai);
  const [st, setSt] = useState<St>({ k: "idle" });
  const [why, setWhy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const inflight = useRef<AbortController | null>(null);
  // Leaving the page mid-read cancels the call, so it doesn't keep spending the viewer's key.
  useEffect(() => () => inflight.current?.abort(), []);

  async function read(file: Blob | null | undefined) {
    if (!file || inflight.current) return;
    if (blocker) { setWhy(true); return; }
    const ctl = new AbortController();
    inflight.current = ctl;
    setSt({ k: "reading" });
    try {
      const img = await shrinkImage(file);
      const { holdings: got, warnings } = await readScreenshot(img, ctl.signal);
      if (ctl.signal.aborted) return;
      if (!got.length) { setSt({ k: "error", msg: "We couldn't read any positions in that screenshot. Try one that shows each ticker and its value, or type them below." }); return; }
      setSt({ k: "review", rows: got.map((h) => ({ s: h.s, v: String(h.v) })), warnings });
    } catch (e) {
      if (ctl.signal.aborted) return;
      const msg = e instanceof TypeError ? "We couldn't reach Metaphases. Check your connection and try again." : (e as Error).message;
      setSt({ k: "error", msg: msg || "We couldn't read that screenshot." });
    } finally {
      inflight.current = null;
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  // Paste a screenshot anywhere on My Money, the holdings box included (text pastes are left alone).
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      if (item) { e.preventDefault(); void readRef.current(item.getAsFile()); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);
  const pick = () => { if (blocker) { setWhy(true); return; } fileRef.current?.click(); };

  const rows = st.k === "review" ? st.rows : [];
  const setRow = (i: number, patch: Partial<DraftRow>) => st.k === "review" && setSt({ ...st, rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const confirmed = draftToHoldings(rows);
  const save = (mode: "replace" | "add") => {
    const next = mode === "add" ? mergeHoldings(holdings, confirmed) : confirmed;
    actions.setHoldings(next);
    onSaved(next);
    setSt({ k: "idle" });
  };

  return (
    <div className="shot" data-testid="shot">
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void read(e.target.files?.[0])} data-testid="shot-file" />
      {st.k !== "review" && (
        <button className="cta cta-ghost shot-pick" onClick={pick} disabled={st.k === "reading"}>
          {st.k === "reading" ? <><MoonLoader /> Reading your screenshot…</> : "Add from a screenshot"}
        </button>
      )}
      {why && blocker && st.k === "idle" && (
        <Notice>
          {blocker === "no-key"
            ? <>Reading a screenshot needs your own Anthropic, OpenAI or Google key (the free brain can't read images). </>
            : <>{PROVIDER_INFO[ai.provider].vendor} can't read screenshots here yet. Switch to Anthropic, OpenAI or Google. </>}
          <button className="link" onClick={openAiSettings}>AI settings</button>
        </Notice>
      )}
      {st.k === "error" && <Notice tone="error">{st.msg}</Notice>}
      {st.k === "review" && (
        <section className="shot-review" aria-label="Check what we read">
          <h4 className="eyebrow">Check what we read · nothing is saved yet</h4>
          <p className="muted small">AI can misread a screenshot. Fix any ticker or value, remove what isn't yours, then save.</p>
          {st.warnings.map((w) => <p key={w} className="muted small">{w}</p>)}
          <table className="shot-table">
            <thead><tr><th scope="col">Ticker</th><th scope="col">Value ($)</th><th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td><input aria-label={`Ticker ${i + 1}`} value={r.s} maxLength={9} autoCapitalize="characters" onChange={(e) => setRow(i, { s: e.target.value.toUpperCase() })} /></td>
                  <td><input aria-label={`Value of ${r.s || `row ${i + 1}`}`} value={r.v} inputMode="decimal" onChange={(e) => setRow(i, { v: e.target.value })} /></td>
                  <td><button className="shot-x" aria-label={`Remove ${r.s || `row ${i + 1}`}`} onClick={() => setSt({ ...st, rows: rows.filter((_, j) => j !== i) })}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small" data-testid="shot-total">{confirmed.length} {confirmed.length === 1 ? "holding" : "holdings"} · {money(confirmed.reduce((a, h) => a + h.v, 0))}</p>
          <div className="row gap">
            <button className="cta cta-primary" disabled={!confirmed.length} onClick={() => save("replace")}>{holdings.length ? "Replace my holdings" : "Save these holdings"}</button>
            {holdings.length > 0 && <button className="cta" disabled={!confirmed.length} onClick={() => save("add")}>Add to my holdings</button>}
            <button className="cta cta-ghost" onClick={() => setSt({ k: "idle" })}>Cancel</button>
          </div>
        </section>
      )}
    </div>
  );
}
