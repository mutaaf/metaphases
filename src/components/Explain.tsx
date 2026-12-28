// 0019 · "Explain like I'm new": a small "?" beside a number (Everyday lens) opens a panel saying what that
// number means for that company. The words are deterministic (shared/explain.ts) and appear with no network;
// "Explain more" asks the AI only on a tap. The panel sits full-width under the row it explains, so it never
// overflows a 390px phone, and focus moves into it and back to the "?" on close.
import { useEffect, useId, useRef, useState } from "react";
import type { TickerResponse } from "../../shared/types";
import { explainLabel, explainNumber, explainQuestion, type ExplainCtx, type ExplainField } from "../../shared/explain";
import { ExplainMoreMount, AiSpark } from "./ai/mount";

/** Which explanation is open in a group (one at a time). */
export function useWhy() {
  const [open, setOpen] = useState<ExplainField | null>(null);
  const base = useId();
  const panelId = (f: ExplainField) => `${base}-why-${f}`;
  return { open, setOpen, panelId };
}
export type Why = ReturnType<typeof useWhy>;

export function WhyButton({ why, field }: { why: Why; field: ExplainField }) {
  const on = why.open === field;
  return (
    <button type="button" className={`why-btn${on ? " on" : ""}`} aria-expanded={on} aria-controls={on ? why.panelId(field) : undefined} data-why-id={why.panelId(field)}
      aria-label={`What does the ${explainLabel(field).toLowerCase()} mean?`} data-why={field}
      onClick={(e) => { e.stopPropagation(); why.setOpen(on ? null : field); }}>
      <span aria-hidden>?</span>
    </button>
  );
}

/** Renders the open explanation among `fields`, if any. */
export function WhyPanel({ why, fields, ctx, data }: { why: Why; fields: ExplainField[]; ctx: ExplainCtx; data: TickerResponse }) {
  const f = why.open && fields.includes(why.open) ? why.open : null;
  if (!f) return null;
  return <WhyBody key={f} why={why} field={f} ctx={ctx} data={data} />;
}

function WhyBody({ why, field, ctx, data }: { why: Why; field: ExplainField; ctx: ExplainCtx; data: TickerResponse }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const e = explainNumber(field, ctx);
  const id = why.panelId(field);
  const close = () => {
    why.setOpen(null);
    // Back to the "?" that opened it (it stays mounted).
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-why-id="${CSS.escape(id)}"]`)?.focus());
  };
  useEffect(() => { ref.current?.focus({ preventScroll: true }); ref.current?.scrollIntoView?.({ block: "nearest" }); }, []);
  return (
    <div className="why-panel" id={id} ref={ref} tabIndex={-1} role="region" aria-label={`${explainLabel(field)}, explained`} data-testid="why-panel" data-esc-local
      onKeyDown={(ev) => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } }} onClick={(ev) => ev.stopPropagation()}>
      <div className="why-head">
        <span className="eyebrow">{explainLabel(field)}, explained</span>
        <button type="button" className="why-x" onClick={close} aria-label="Close the explanation">
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" /></svg>
        </button>
      </div>
      <b className="why-title">{e.title}</b>
      {e.lines.map((l) => <p key={l}>{l}</p>)}
      {more
        ? <ExplainMoreMount data={data} field={field} question={explainQuestion(field, ctx, data.symbol)} />
        : <button type="button" className="link-quiet why-more" onClick={() => { setMore(true); ref.current?.focus({ preventScroll: true }); }}><AiSpark size={12} /> Explain more with AI</button>}
    </div>
  );
}
