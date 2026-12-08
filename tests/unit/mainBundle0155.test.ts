// 0155: the main JS chunk sat 157 B under CI's 120 kB gzip budget. The ticker sheet (and the sheet-only depth
// widgets) now load on demand, so they must stay out of the static import graph of the entry point. A plain
// `import { X } from "./TickerSheet"` anywhere the calendar reaches would quietly pull ~12 kB gzip back in.
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm;

function resolveLocal(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(from), spec);
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const p = base + ext;
    if (existsSync(p) && /\.tsx?$/.test(p)) return p;
  }
  return null;
}

/** Every local module the entry reaches through static (non-type) imports. */
function staticGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(STATIC_IMPORT)) {
      const p = resolveLocal(f, m[1]);
      if (p) stack.push(p);
    }
  }
  return seen;
}

describe("0155 main bundle keeps the ticker sheet lazy", () => {
  const graph = [...staticGraph(resolve(ROOT, "src/main.tsx"))].map((p) => p.slice(ROOT.length + 1));

  it("the calendar entry reaches the calendar itself", () => {
    expect(graph).toContain("src/components/Calendar.tsx");
    expect(graph).toContain("src/components/MacroStrip.tsx");
  });

  it("the ticker sheet and its depth widgets are not statically imported from the entry", () => {
    expect(graph).not.toContain("src/components/TickerSheet.tsx");
    expect(graph).not.toContain("src/components/Depth.tsx");
  });
});
