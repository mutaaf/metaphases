// 0019 "Explain more": one AI paragraph about one number, written only after a tap and cached per
// symbol + field per day so a reopen doesn't spend again. Lazy-loaded (AI UI never ships in the main bundle).
import { useEffect, useRef, useState } from "react";
import type { TickerResponse } from "../../../shared/types";
import { brainLabel, cachedPreview, openAiSettings, savePreview, streamAi, useAiSettings } from "../../lib/ai";
import { tickerContext } from "../../lib/aiContext";
import { todayISO } from "../../lib/dates";
import { Markdown } from "./Markdown";
import { MoonLoader } from "./mount";

export const explainCacheId = (symbol: string, field: string, day = todayISO()) => `x:${symbol}:${field}:${day}`;

export default function ExplainMore({ data, field, question }: { data: TickerResponse; field: string; question: string }) {
  const s = useAiSettings();
  const id = explainCacheId(data.symbol, field);
  const [text, setText] = useState<string>(() => cachedPreview(id) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);

  async function write() {
    setBusy(true); setError(null); setText("");
    abort.current = new AbortController();
    let out = "";
    let failed = false;
    try {
      for await (const ev of streamAi({ task: "ask", context: { ticker: tickerContext(data) }, question, signal: abort.current.signal })) {
        if ("t" in ev) { out += ev.t; setText(out); }
        else if ("error" in ev) { failed = true; setError(ev.error); break; }
      }
      if (out && !failed) savePreview(id, out);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("The connection dropped. Try again.");
    } finally {
      setBusy(false);
    }
  }

  // Mounted only by the "Explain more" tap, so writing straight away is still an explicit request.
  useEffect(() => {
    if (!cachedPreview(id)) void write();
    return () => abort.current?.abort();
  }, []);

  return (
    <div className="why-ai" ref={box} tabIndex={-1} aria-live="polite" data-testid="why-ai">
      {busy && !text && <p className="ask-wait"><MoonLoader /> Reading {data.symbol}'s numbers…</p>}
      {text && <Markdown text={text} />}
      {error && <p className="aip-error">{error} {!busy && <button className="link" onClick={() => { box.current?.focus({ preventScroll: true }); void write(); }}>Try again</button>} {/key|limit|resting/i.test(error) && <button className="link" onClick={openAiSettings}>AI settings</button>}</p>}
      <p className="why-ai-foot"><button className="link-quiet" onClick={openAiSettings}>{brainLabel(s)}</button> · written from this page's numbers, never advice</p>
    </div>
  );
}
