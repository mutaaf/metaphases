// 0008: a missing moon phase is explained, never silently blank.
// 0179: the note says what we haven't found, never that the company hasn't said (0113, 0163): its announcement may
// exist where we haven't looked.
export function tbaNoteText(n: number): string {
  return `We haven't found whether ${n === 1 ? "this company reports" : "these companies report"} before the open, during market hours or after the close, so the moon is drawn as a dotted ring.`;
}

// Rows held back for a re-check (0114, `hu`) have a time from the feed, so they aren't counted here.
export function TbaNote({ n }: { n: number }) {
  if (!n) return null;
  return <p className="muted small sess-note" data-testid="tba-note">{tbaNoteText(n)}</p>;
}
