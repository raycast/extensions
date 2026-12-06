export type DiffOp = { type: "equal" | "insert" | "delete"; line: string; a?: number; b?: number };

export const DIFF_LINE_LIMIT = 50_000;

/** Myers' O(ND) diff over lines. Returns every line tagged equal, delete (from a) or insert (from b). */
export function diffLines(a: string[], b: string[]): DiffOp[] {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const offset = max;
  const v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  outer: for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
      else x = v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        trace.push(v.slice());
        break outer;
      }
    }
  }
  // Backtrack.
  const ops: DiffOp[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 2; d >= 0 && (x > 0 || y > 0); d -= 1) {
    const vd = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && vd[offset + k - 1] < vd[offset + k + 1]) ? k + 1 : k - 1;
    const prevX = vd[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ type: "equal", line: a[x - 1], a: x, b: y });
      x -= 1;
      y -= 1;
    }
    if (d > 0) {
      if (x === prevX) ops.push({ type: "insert", line: b[y - 1], b: y });
      else ops.push({ type: "delete", line: a[x - 1], a: x });
    }
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) {
    ops.push({ type: "equal", line: a[x - 1], a: x, b: y });
    x -= 1;
    y -= 1;
  }
  return ops.reverse();
}

export interface DiffSummary {
  added: number;
  removed: number;
  identical: boolean;
}

export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** A unified diff ("@@ -a,b +c,d @@") with `context` lines around each change. */
export function unifiedDiff(
  aText: string,
  bText: string,
  aName = "a",
  bName = "b",
  context = 3,
): { text: string; summary: DiffSummary } {
  const a = splitLines(aText);
  const b = splitLines(bText);
  if (a.length > DIFF_LINE_LIMIT || b.length > DIFF_LINE_LIMIT)
    throw new Error(`Files longer than ${DIFF_LINE_LIMIT.toLocaleString()} lines are too large to compare here`);
  const ops = diffLines(a, b);
  const added = ops.filter((o) => o.type === "insert").length;
  const removed = ops.filter((o) => o.type === "delete").length;
  if (added === 0 && removed === 0) return { text: "", summary: { added, removed, identical: true } };

  const changeIdx = ops.map((o, i) => (o.type === "equal" ? -1 : i)).filter((i) => i >= 0);
  const hunks: [number, number][] = [];
  for (const i of changeIdx) {
    const start = Math.max(0, i - context);
    const end = Math.min(ops.length - 1, i + context);
    const last = hunks[hunks.length - 1];
    if (last && start <= last[1] + 1) last[1] = end;
    else hunks.push([start, end]);
  }
  const lines = [`--- ${aName}`, `+++ ${bName}`];
  for (const [start, end] of hunks) {
    const slice = ops.slice(start, end + 1);
    const aStart = slice.find((o) => o.a !== undefined)?.a ?? 0;
    const bStart = slice.find((o) => o.b !== undefined)?.b ?? 0;
    const aCount = slice.filter((o) => o.type !== "insert").length;
    const bCount = slice.filter((o) => o.type !== "delete").length;
    lines.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
    for (const o of slice) lines.push(`${o.type === "equal" ? " " : o.type === "insert" ? "+" : "-"}${o.line}`);
  }
  return { text: `${lines.join("\n")}\n`, summary: { added, removed, identical: false } };
}
