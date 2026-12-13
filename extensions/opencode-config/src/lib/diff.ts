/** Minimal line diff for previewing changes (unified format, `diff` code block friendly). */

type Op = { type: " " | "-" | "+"; line: string };

const MAX_CELLS = 4_000_000;

function diffLines(a: string[], b: string[]): Op[] {
  // Trim the common prefix and suffix so the LCS table only covers the changed middle.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const ops: Op[] = a.slice(0, start).map((line) => ({ type: " ", line }));

  if (midA.length * midB.length > MAX_CELLS) {
    ops.push(
      ...midA.map((line) => ({ type: "-" as const, line })),
      ...midB.map((line) => ({ type: "+" as const, line })),
    );
  } else {
    const n = midA.length;
    const m = midB.length;
    const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = midA[i] === midB[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && midA[i] === midB[j]) {
        ops.push({ type: " ", line: midA[i] });
        i++;
        j++;
      } else if (i < n && (j >= m || lcs[i + 1][j] >= lcs[i][j + 1])) {
        ops.push({ type: "-", line: midA[i++] });
      } else {
        ops.push({ type: "+", line: midB[j++] });
      }
    }
  }
  ops.push(...a.slice(endA).map((line) => ({ type: " " as const, line })));
  return ops;
}

export interface DiffSummary {
  text: string;
  added: number;
  removed: number;
}

/** Unified diff of two texts with `context` unchanged lines around each change. */
export function unifiedDiff(before: string, after: string, context = 3): DiffSummary {
  const ops = diffLines(before.split(/\r?\n/), after.split(/\r?\n/));
  const keep = new Array<boolean>(ops.length).fill(false);
  ops.forEach((op, index) => {
    if (op.type === " ") return;
    for (let k = Math.max(0, index - context); k <= Math.min(ops.length - 1, index + context); k++) keep[k] = true;
  });
  const lines: string[] = [];
  let skipping = false;
  ops.forEach((op, index) => {
    if (!keep[index]) {
      if (!skipping && lines.length > 0) lines.push("@@");
      skipping = true;
      return;
    }
    skipping = false;
    lines.push(`${op.type} ${op.line}`);
  });
  if (lines[lines.length - 1] === "@@") lines.pop();
  return {
    text: lines.join("\n"),
    added: ops.filter((o) => o.type === "+").length,
    removed: ops.filter((o) => o.type === "-").length,
  };
}
