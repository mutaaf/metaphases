// 0149: the client's copy of `data/eps-basis.json`, symbol → the estimate's basis label, so the main bundle doesn't
// carry the sources and notes. A unit test keeps it equal to the file (epsBasis0149.test.ts).
export const EST_TAGS: Record<string, "GAAP" | "adjusted"> = { CHWY: "GAAP" };
